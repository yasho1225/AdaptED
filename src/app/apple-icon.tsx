import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Same mark as icon.svg: a worksheet with one line highlighted. */
export default function AppleIcon() {
  const line = (w: number, color: string) => <div style={{ width: w, height: 17, background: color }} />;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", background: "#2d3036", display: "flex", flexDirection: "column", justifyContent: "center", gap: 20, padding: "0 34px" }}>
        {line(101, "#f4f3ef")}
        <div style={{ display: "flex", alignItems: "center", width: 124, height: 35, margin: "0 -11px", padding: "0 11px", borderRadius: 8, background: "#ffd43b" }}>{line(68, "#17181b")}</div>
        {line(62, "#f4f3ef")}
      </div>
    ),
    size,
  );
}
