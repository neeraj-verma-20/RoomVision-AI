"use client";

import { ChevronsLeftRight } from "lucide-react";
import type { CSSProperties } from "react";

type Props = {
  before: string;
  after: string;
  subject: string;
  split: number;
  onSplit: (split: number) => void;
};

export function Comparison({ before, after, subject, split, onSplit }: Props) {
  return (
    <div className="comparison" style={{ "--split": `${split}%` } as CSSProperties}>
      {/* Image URLs include local assets and temporary blob URLs. */}
      <img src={after} alt={`${subject} with the furniture in place`} draggable={false} />
      <img className="before-image" src={before} alt={`${subject} before furniture placement`} draggable={false} />
      <span className="image-tag before-tag" aria-hidden="true">Before</span>
      <span className="image-tag after-tag" aria-hidden="true">After</span>
      <span className="divider" aria-hidden="true"><span className="divider-handle"><ChevronsLeftRight size={22} strokeWidth={1.8} /></span></span>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(event) => onSplit(Number(event.currentTarget.value))}
        aria-label="Before and after comparison"
        aria-valuetext={`${split}% before, ${100 - split}% after`}
      />
    </div>
  );
}
