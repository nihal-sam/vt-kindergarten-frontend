import React from 'react';

interface SchoolLogoProps {
  className?: string;
}

export function SchoolLogo({ className = 'h-9 w-9' }: SchoolLogoProps) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden bg-white shrink-0 ${className}`}
    >
      <img
        src="/assets/aistudio/image_902d3fb0.png"
        alt="VT Kindergarten School logo"
        className="h-full w-full object-cover scale-[1.09]"
      />
    </span>
  );
}
