import { ImageResponse } from "next/og";
import React from "react";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 38,
        background: "#061b1a",
      }}
    >
      <svg width="150" height="150" viewBox="0 0 128 128" fill="none">
        <path
          d="M64 7C69 37 91 59 121 64C91 69 69 91 64 121C59 91 37 69 7 64C37 59 59 37 64 7Z"
          fill="#16c9ae"
          stroke="#b8fff0"
          strokeWidth="5"
          strokeLinejoin="round"
        />
      </svg>
    </div>,
    size,
  );
}
