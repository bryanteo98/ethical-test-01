import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const bucketName = "Partner Files";
const maxImageSize = 10 * 1024 * 1024;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Missing required Supabase function environment variables");
}

const adminClient = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

class PaymentFunctionError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function decodeBase64(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function encodeBase64Url(value: Uint8Array) {
  return btoa(String.fromCharCode(...value))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeBase64Url(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return decodeBase64(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
}

async function getSessionSigningKey() {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(serviceRoleKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function createSession(
  account: Record<string, unknown>,
  role: "admin" | "partner",
) {
  const payload = encodeBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        id: String(account.id),
        email: String(account.email).trim().toLowerCase(),
        role,
        exp: Math.floor(Date.now() / 1000) + 3 * 24 * 60 * 60,
      }),
    ),
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    await getSessionSigningKey(),
    new TextEncoder().encode(payload),
  );
  return `${payload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

async function authenticateSession(
  token: string,
  expectedRole: "admin" | "partner",
) {
  const [payload, encodedSignature, ...extra] = token.split(".");
  if (!payload || !encodedSignature || extra.length) {
    throw new PaymentFunctionError(401, "Payment session is invalid");
  }

  const valid = await crypto.subtle.verify(
    "HMAC",
    await getSessionSigningKey(),
    decodeBase64Url(encodedSignature),
    new TextEncoder().encode(payload),
  );
  if (!valid) {
    throw new PaymentFunctionError(401, "Payment session is invalid");
  }

  let claims: { id?: string; email?: string; role?: string; exp?: number };
  try {
    claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(payload)));
  } catch {
    throw new PaymentFunctionError(401, "Payment session is invalid");
  }
  if (
    !claims.id ||
    !claims.email ||
    claims.role !== expectedRole ||
    typeof claims.exp !== "number" ||
    !Number.isInteger(claims.exp)
  ) {
    throw new PaymentFunctionError(401, "Payment session is invalid");
  }
  if (claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new PaymentFunctionError(401, "Payment session has expired");
  }

  const table = expectedRole === "admin" ? "Ethical_user" : "Ethical_partner";
  const { data: account, error } = await adminClient
    .from(table)
    .select("*")
    .eq("id", claims.id)
    .maybeSingle();
  if (error) {
    console.error("Unable to validate payment session:", error);
    throw new PaymentFunctionError(500, "Unable to verify payment session");
  }
  const accountRole = String(account?.role || account?.type || "")
    .trim()
    .toLowerCase();
  const roleMatches =
    expectedRole === "admin"
      ? ["admin", "administrator"].includes(accountRole)
      : String(account?.status || "").trim().toLowerCase() === "approved";
  if (
    !account ||
    String(account.email).trim().toLowerCase() !== claims.email ||
    !roleMatches
  ) {
    throw new PaymentFunctionError(403, "Payment access is no longer available");
  }
  return account;
}

async function passwordMatches(password: string, storedHash: string) {
  const [, algorithm, iterationValue, encodedSalt, encodedHash] =
    storedHash.split("$");
  const iterations = Number(iterationValue);
  if (
    algorithm !== "pbkdf2-sha256" ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 1_000_000 ||
    !encodedSalt ||
    !encodedHash
  ) {
    return false;
  }

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const calculatedHash = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: decodeBase64(encodedSalt),
        iterations,
        hash: "SHA-256",
      },
      keyMaterial,
      256,
    ),
  );
  const expectedHash = decodeBase64(encodedHash);
  if (calculatedHash.length !== expectedHash.length) return false;

  let difference = 0;
  for (let index = 0; index < calculatedHash.length; index += 1) {
    difference |= calculatedHash[index] ^ expectedHash[index];
  }
  return difference === 0;
}

async function rejectIfRateLimited(email: string) {
  const { data, error } = await adminClient
    .from("payment_review_auth_attempts")
    .select("locked_until")
    .eq("email", email)
    .maybeSingle();

  if (error) {
    console.error("Unable to check payment action rate limit:", error);
    throw new PaymentFunctionError(500, "Unable to verify credentials");
  }

  if (data?.locked_until && Date.parse(data.locked_until) > Date.now()) {
    throw new PaymentFunctionError(
      429,
      "Too many failed attempts. Try again in 15 minutes.",
    );
  }
}

async function authenticate(emailValue: string, password: string, role: "admin" | "partner") {
  const email = emailValue.trim().toLowerCase();
  if (!email || !password) {
    throw new PaymentFunctionError(401, "Invalid email or password");
  }

  await rejectIfRateLimited(email);

  const table = role === "admin" ? "Ethical_user" : "Ethical_partner";
  const { data: account, error } = await adminClient
    .from(table)
    .select("*")
    .eq("email", email)
    .maybeSingle();

  if (error) {
    console.error("Unable to load payment action account:", error);
    throw new PaymentFunctionError(500, "Unable to verify credentials");
  }

  if (!account) throw new PaymentFunctionError(401, "Invalid email or password");

  const accountRole = String(account.role || account.type || "")
    .trim()
    .toLowerCase();
  const isExpectedRole =
    role === "admin"
      ? ["admin", "administrator"].includes(accountRole)
      : true;

  if (!isExpectedRole || !account.password_hash) {
    throw new PaymentFunctionError(401, "Invalid email or password");
  }

  const passwordIsValid = await passwordMatches(password, account.password_hash);
  if (!passwordIsValid) {
    const { data: lockedUntil, error: rateLimitError } = await adminClient.rpc(
      "record_payment_review_auth_failure",
      { p_email: email },
    );
    if (rateLimitError) {
      console.error("Unable to record failed payment action login:", rateLimitError);
      throw new PaymentFunctionError(500, "Unable to verify credentials");
    }
    if (lockedUntil && Date.parse(lockedUntil) > Date.now()) {
      throw new PaymentFunctionError(
        429,
        "Too many failed attempts. Try again in 15 minutes.",
      );
    }
    throw new PaymentFunctionError(401, "Invalid email or password");
  }

  const { error: resetError } = await adminClient.rpc(
    "reset_payment_review_auth_failures",
    { p_email: email },
  );
  if (resetError) {
    console.error("Unable to clear payment action login failures:", resetError);
    throw new PaymentFunctionError(500, "Unable to verify credentials");
  }

  if (
    role === "partner" &&
    String(account.status || "").trim().toLowerCase() !== "approved"
  ) {
    throw new PaymentFunctionError(
      403,
      "Your partner account must be approved before uploading payment proof",
    );
  }

  return account;
}

async function getLead(leadId: string) {
  const { data, error } = await adminClient
    .from("Ethical_lead")
    .select("id, partner_id, status, payment_status, payment_proof_path")
    .eq("id", leadId)
    .maybeSingle();

  if (error) {
    console.error("Unable to load payment review lead:", error);
    throw new PaymentFunctionError(500, "Unable to load the lead");
  }
  if (!data) throw new PaymentFunctionError(404, "Lead not found");
  return data;
}

async function getPaymentProofPath(lead: {
  id: string | number;
  partner_id: string | number | null;
}) {
  if (lead.partner_id == null) {
    throw new PaymentFunctionError(404, "The lead has no assigned partner");
  }

  const { data: partner, error: partnerError } = await adminClient
    .from("Ethical_partner")
    .select("company_name")
    .eq("id", lead.partner_id)
    .maybeSingle();
  if (partnerError) {
    console.error("Unable to load payment proof partner:", partnerError);
    throw new PaymentFunctionError(500, "Unable to locate payment proof");
  }
  if (!partner) {
    throw new PaymentFunctionError(404, "The lead's partner was not found");
  }

  const companyFolder = requiredPathSegment(
    partner.company_name,
    "Company name",
  );
  const leadFolder = requiredPathSegment(String(lead.id), "Lead ID");
  const folderPath = `${companyFolder}/Lead-${leadFolder}`;
  const { data: files, error: listError } = await adminClient.storage
    .from(bucketName)
    .list(folderPath, {
      limit: 100,
      sortBy: { column: "name", order: "desc" },
    });

  if (listError) {
    console.error("Unable to list payment proof images:", listError);
    throw new PaymentFunctionError(500, "Unable to load payment proof image");
  }

  const proof = files?.find((file) => file.id && file.name);
  if (!proof) {
    throw new PaymentFunctionError(
      404,
      "No payment proof image was found in the partner's lead folder",
    );
  }
  return `${folderPath}/${proof.name}`;
}

function sanitizePathSegment(value: string) {
  return [...value.trim().normalize("NFKC")]
    .map((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return "/\\?#%".includes(character) ||
        codePoint <= 31 ||
        codePoint === 127
        ? "_"
        : character;
    })
    .join("");
}

function requiredPathSegment(value: unknown, label: string) {
  if (typeof value !== "string") {
    throw new PaymentFunctionError(400, `${label} is required`);
  }
  const segment = sanitizePathSegment(value);
  if (!segment || segment === "." || segment === "..") {
    throw new PaymentFunctionError(400, `${label} is required`);
  }
  return segment;
}

async function uploadPaymentProof(
  email: string,
  password: string,
  leadId: string,
  file: File,
) {
  if (!file.type.startsWith("image/") || file.size <= 0 || file.size > maxImageSize) {
    throw new PaymentFunctionError(
      400,
      "Choose a non-empty image no larger than 10 MB",
    );
  }

  const partner = await authenticate(email, password, "partner");
  const lead = await getLead(leadId);
  if (String(lead.partner_id) !== String(partner.id)) {
    throw new PaymentFunctionError(403, "This lead is not assigned to your account");
  }
  if (String(lead.status).trim().toLowerCase() !== "ongoing") {
    throw new PaymentFunctionError(409, "Payment proof can only be uploaded for an ongoing lead");
  }
  if (lead.payment_status !== "pending" || lead.payment_proof_path) {
    throw new PaymentFunctionError(409, "This lead already has payment proof under review");
  }

  const companyFolder = requiredPathSegment(partner.company_name, "Company name");
  const leadFolder = requiredPathSegment(leadId, "Lead ID");
  const fileName = sanitizePathSegment(file.name) || "payment-image";
  const path = `${companyFolder}/Lead-${leadFolder}/${Date.now()}-${crypto.randomUUID()}-${fileName}`;

  const { error: uploadError } = await adminClient.storage
    .from(bucketName)
    .upload(path, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
  if (uploadError) {
    console.error("Unable to upload payment proof:", uploadError);
    throw new PaymentFunctionError(500, "Unable to upload payment proof");
  }

  const { data: updatedLead, error: updateError } = await adminClient
    .from("Ethical_lead")
    .update({ payment_status: "uploaded", payment_proof_path: path })
    .eq("id", leadId)
    .eq("partner_id", partner.id)
    .eq("status", "ongoing")
    .eq("payment_status", "pending")
    .is("payment_proof_path", null)
    .select("id, status, payment_status, payment_proof_path")
    .maybeSingle();

  if (updateError || !updatedLead) {
    const { error: cleanupError } = await adminClient.storage
      .from(bucketName)
      .remove([path]);
    if (cleanupError) {
      console.error("Unable to clean up an unlinked payment proof:", cleanupError);
      throw new PaymentFunctionError(
        500,
        "Upload could not be linked to the lead; administrator cleanup is required",
      );
    }
    if (updateError) {
      console.error("Unable to save payment proof details:", updateError);
      throw new PaymentFunctionError(500, "Unable to save payment proof details");
    }
    throw new PaymentFunctionError(409, "The lead changed while uploading; try again");
  }

  return { lead: updatedLead };
}

async function reviewPayment(
  action: string,
  email: string,
  password: string,
  leadId: string,
  sessionToken: string,
) {
  if (action === "preview") {
    await authenticateSession(sessionToken, "admin");
  } else {
    await authenticate(email, password, "admin");
  }
  const lead = await getLead(leadId);

  if (lead.payment_status !== "uploaded") {
    throw new PaymentFunctionError(409, "This lead has no uploaded payment proof");
  }
  const proofPath = await getPaymentProofPath(lead);

  if (action === "preview") {
    const { data, error } = await adminClient.storage
      .from(bucketName)
      .createSignedUrl(proofPath, 120);
    if (error) {
      console.error("Unable to create payment proof preview URL:", error);
      throw new PaymentFunctionError(500, "Unable to preview payment proof");
    }
    return { signedUrl: data.signedUrl };
  }

  if (String(lead.status).trim().toLowerCase() !== "ongoing") {
    throw new PaymentFunctionError(409, "Only ongoing leads can be reviewed");
  }

  if (action === "accept") {
    const { data, error } = await adminClient
      .from("Ethical_lead")
      .update({ status: "completed", payment_status: "accepted" })
      .eq("id", leadId)
      .eq("status", "ongoing")
      .eq("payment_status", "uploaded")
      .select("id, status, payment_status, payment_proof_path")
      .maybeSingle();

    if (error) {
      console.error("Unable to accept payment proof:", error);
      throw new PaymentFunctionError(500, "Unable to accept payment proof");
    }
    if (!data) throw new PaymentFunctionError(409, "The lead changed; refresh and try again");
    return { lead: data };
  }

  if (action === "decline") {
    const { data, error } = await adminClient
      .from("Ethical_lead")
      .update({ payment_status: "pending", payment_proof_path: null })
      .eq("id", leadId)
      .eq("status", "ongoing")
      .eq("payment_status", "uploaded")
      .select("id, status, payment_status, payment_proof_path")
      .maybeSingle();

    if (error) {
      console.error("Unable to reset declined payment proof:", error);
      throw new PaymentFunctionError(500, "Unable to decline payment proof");
    }
    if (!data) throw new PaymentFunctionError(409, "The lead changed; refresh and try again");

    const { error: deleteError } = await adminClient.storage
      .from(bucketName)
      .remove([proofPath]);
    return {
      lead: data,
      warning: deleteError
        ? "Payment was reset, but the rejected image could not be deleted."
        : null,
    };
  }

  throw new PaymentFunctionError(400, "Unsupported payment review action");
}

async function previewPartnerPayment(sessionToken: string, leadId: string) {
  const partner = await authenticateSession(sessionToken, "partner");
  const lead = await getLead(leadId);
  if (String(lead.partner_id) !== String(partner.id)) {
    throw new PaymentFunctionError(403, "This lead is not assigned to your account");
  }
  if (!["uploaded", "accepted"].includes(String(lead.payment_status))) {
    throw new PaymentFunctionError(409, "This lead has no uploaded payment proof");
  }

  const proofPath = await getPaymentProofPath(lead);
  const { data, error } = await adminClient.storage
    .from(bucketName)
    .createSignedUrl(proofPath, 120);
  if (error) {
    console.error("Unable to create partner payment proof preview URL:", error);
    throw new PaymentFunctionError(500, "Unable to preview payment proof");
  }
  return { signedUrl: data.signedUrl };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return respond({ error: "Method not allowed" }, 405);
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    let action: string;
    let email: string;
    let password: string;
    let leadId: string;
    let role: string;
    let sessionToken: string;
    let file: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      action = String(formData.get("action") || "");
      email = String(formData.get("email") || "");
      password = String(formData.get("password") || "");
      leadId = String(formData.get("leadId") || "");
      role = String(formData.get("role") || "");
      sessionToken = String(formData.get("sessionToken") || "");
      const fileEntry = formData.get("file");
      file = fileEntry instanceof File ? fileEntry : null;
    } else {
      const body = await request.json();
      action = String(body.action || "");
      email = String(body.email || "");
      password = String(body.password || "");
      leadId = String(body.leadId || "");
      role = String(body.role || "");
      sessionToken = String(body.sessionToken || "");
    }

    if (action === "create-session") {
      if (role !== "admin" && role !== "partner") {
        throw new PaymentFunctionError(400, "Unsupported session role");
      }
      const account = await authenticate(email, password, role);
      return respond({ sessionToken: await createSession(account, role) });
    }

    if (!leadId) throw new PaymentFunctionError(400, "Lead ID is required");

    let result: Record<string, unknown>;
    if (action === "upload") {
      if (!file) {
        throw new PaymentFunctionError(400, "Payment image is required");
      }
      result = await uploadPaymentProof(email, password, leadId, file);
    } else if (action === "partner-preview") {
      result = await previewPartnerPayment(sessionToken, leadId);
    } else {
      result = await reviewPayment(action, email, password, leadId, sessionToken);
    }

    return respond(result);
  } catch (error) {
    if (error instanceof PaymentFunctionError) {
      return respond({ error: error.message }, error.status);
    }
    console.error("Unexpected payment review function error:", error);
    return respond({ error: "Payment request could not be completed" }, 500);
  }
});
