import { QRCodeSVG } from "qrcode.react";

interface Props {
  url: string;
  label?: string;
  size?: number;
}

/**
 * QRCodeBox — renders a scannable QR code for the patient share link.
 * Default 250×250 SVG, light card framing with a subtle shadow.
 *
 * Mounted inside ShareLink (and reusable by the review-approve flow).
 */
export function QRCodeBox({
  url,
  label = "Scan with patient's device",
  size = 250,
}: Props) {
  return (
    <div
      className="inline-flex flex-col items-center gap-3 rounded-xl p-4 bg-white"
      style={{
        border: "1px solid #E5E5E3",
        boxShadow: "0 1px 2px rgba(20, 20, 20, 0.04), 0 4px 12px rgba(20, 20, 20, 0.06)",
      }}
    >
      <div
        className="rounded-lg p-2 bg-white"
        style={{ border: "1px solid #EFEDE8" }}
      >
        <QRCodeSVG
          value={url}
          size={size}
          level="M"
          marginSize={2}
          fgColor="#1A1A1A"
          bgColor="#FFFFFF"
        />
      </div>
      <div className="text-center max-w-[260px]">
        <p className="text-xs" style={{ color: "#6B6B6B" }}>
          {label}
        </p>
      </div>
    </div>
  );
}

export default QRCodeBox;
