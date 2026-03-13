import React from "react";
import { NodeProps } from "reactflow";

export type PersonNodeData = {
  name?: string;
  subtitle?: string;
  photoUrl?: string;
  selected?: boolean;
  hasStoredPosition?: boolean;
};

export default function PersonNode({ data }: NodeProps<PersonNodeData>) {
  const initials = data.name
    ? data.name
        .split(" ")
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
    : "?";

  return (
    <div className={`node-card ${data.selected ? "selected" : ""}`}>
      <div className="node-avatar">
        {data.photoUrl ? (
          <img src={data.photoUrl} alt={data.name || "Person"} />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      <div>
        <div className="node-name">{data.name || "Unnamed"}</div>
        <div className="muted">{data.subtitle || "Tap to edit"}</div>
      </div>
    </div>
  );
}
