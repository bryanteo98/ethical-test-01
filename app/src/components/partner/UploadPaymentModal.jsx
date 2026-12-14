import { useEffect, useState } from "react";
import "./UploadPaymentModal.css";
import Field from "../Field.jsx";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

export default function UploadPaymentModal({
  lead,
  partnerEmail,
  partnerName,
  isUploading,
  onClose,
  onUpload,
}) {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!previewUrl) return undefined;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleFileChange = (event) => {
    const selectedFile = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    setError("");

    if (!selectedFile) return;

    if (!selectedFile.type.startsWith("image/")) {
      setFile(null);
      setPreviewUrl(null);
      setError("Choose an image file.");
      return;
    }
    if (selectedFile.size <= 0) {
      setFile(null);
      setPreviewUrl(null);
      setError("The selected image is empty.");
      return;
    }
    if (selectedFile.size > MAX_IMAGE_SIZE) {
      setFile(null);
      setPreviewUrl(null);
      setError("The image must be 10 MB or smaller.");
      return;
    }

    setFile(selectedFile);
    setPreviewUrl(URL.createObjectURL(selectedFile));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!file || !password) {
      setError(
        !file
          ? "Choose an image before uploading."
          : "Enter your password to confirm the upload.",
      );
      return;
    }
    setError("");
    try {
      await onUpload(lead, file, password);
      onClose();
    } catch (uploadError) {
      setError(
        uploadError?.message || "Unable to upload the payment image.",
      );
    }
  };

  const closeIfIdle = () => {
    if (!isUploading) onClose();
  };

  return (
    <div className="modal-overlay" onClick={closeIfIdle}>
      <div
        className="modal payment-upload-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-upload-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          className="payment-upload-close"
          type="button"
          onClick={closeIfIdle}
          disabled={isUploading}
          aria-label="Close payment image upload"
        >
          ×
        </button>
        <h3 id="payment-upload-title">Upload Payment Image</h3>
        <p className="payment-upload-description">
          Add payment proof for {lead.client}. Choose an image up to 10 MB.
        </p>

        <form onSubmit={handleSubmit}>
          <Field
            label={`Confirm password for ${partnerEmail}`}
            name="payment-upload-password"
            type="password"
            value={password}
            onChange={setPassword}
            placeholder="Account password"
            required
          />
          <label className="payment-file-picker">
            <span>{file ? "Choose a different image" : "Choose an image"}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              disabled={isUploading}
              aria-label="Choose payment image"
            />
          </label>

          {previewUrl && (
            <div className="payment-upload-preview">
              <img src={previewUrl} alt="Selected payment proof preview" />
            </div>
          )}

          {file && (
            <div className="payment-upload-file">
              <span>{file.name}</span>
              <span>{(file.size / (1024 * 1024)).toFixed(2)} MB</span>
            </div>
          )}

          {error && (
            <p className="payment-upload-error" role="alert">
              {error}
            </p>
          )}

          <div className="payment-upload-actions">
            <button
              className="action"
              type="button"
              onClick={onClose}
              disabled={isUploading}
            >
              Cancel
            </button>
            <button
              className="action primary"
              type="submit"
              disabled={isUploading || !file || !password}
            >
              {isUploading ? "Uploading..." : "Upload Payment"}
            </button>
          </div>
          <span className="payment-upload-partner">{partnerName}</span>
        </form>
      </div>
    </div>
  );
}
