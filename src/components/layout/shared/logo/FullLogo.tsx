"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";

const FullLogo = () => (
  <Link
    href="/"
    aria-label="THE HIT HUB home"
    className="flex items-center gap-2"
  >
    <Image
      src="/images/logos/thehithub-mark.png"
      alt=""
      width={44}
      height={44}
      priority
      className="h-10 w-10 shrink-0 object-contain"
    />
    <span className="flex flex-col leading-tight">
      <span className="text-sm font-extrabold tracking-wide text-[#123c24] dark:text-white">
        THE HIT HUB
      </span>
      <span className="text-[9px] font-semibold tracking-wider text-[#4f9b34]">
        WHERE EVERY HIT HAS A STORY!
      </span>
    </span>
  </Link>
);

export default FullLogo;
