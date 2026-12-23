"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";

const Logo = () => (
  <Link href="/" aria-label="THE HIT HUB home" className="inline-flex">
    <Image
      src="/images/logos/thehithub-mark.png"
      alt="THE HIT HUB"
      width={104}
      height={104}
      priority
      className="h-24 w-24 object-contain"
    />
  </Link>
);

export default Logo;
