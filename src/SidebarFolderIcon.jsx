import React from "react";

export default function SidebarFolderIcon({ color }) {
  return (
    <svg
      className="sidebar-file-icon"
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      stroke="currentColor"
      fill={color ? "currentColor" : "#43444b"}
      fillOpacity={color ? 0.32 : 1}
      style={{ color: color || "#c3c6cb" }}
    >
      <path d="M1.5 4A1.5 1.5 0 0 1 3 2.5h2.5c.5 0 .8.2 1.1.6l.8 1c.2.3.5.4.9.4H13A1.5 1.5 0 0 1 14.5 6v6a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12Z" />
    </svg>
  );
}
