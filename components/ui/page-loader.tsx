"use client"

import React from "react"
import { cn } from "@/lib/utils"

interface PageLoaderProps {
  label?: string
  sublabel?: string
  fullScreen?: boolean
  className?: string
}

export function PageLoader({
  label = "Loading...",
  sublabel,
  fullScreen = false,
  className,
}: PageLoaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-4 py-16 px-4 select-none",
        fullScreen && "min-h-[70vh] w-full",
        className
      )}
    >
      {/* Orbital brand loader */}
      <div className="relative flex items-center justify-center h-16 w-16">
        {/* Soft outer pulse */}
        <span className="absolute inset-0 rounded-full bg-slate-900/5 dark:bg-white/10 animate-ping [animation-duration:2s]" />
        {/* Outer rotating gradient-like arc */}
        <span className="absolute inset-0 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-slate-900 dark:border-t-white animate-spin [animation-duration:0.9s]" />
        {/* Counter-rotating inner ring */}
        <span className="absolute inset-2 rounded-full border-2 border-transparent border-b-amber-500/80 animate-spin [animation-direction:reverse] [animation-duration:1.4s]" />
        {/* Brand mark */}
        <div className="relative h-8 w-8 rounded-full bg-white dark:bg-slate-900 shadow-xs border border-slate-100 dark:border-slate-800 flex items-center justify-center overflow-hidden">
          <img
            src="/logo-icon.png"
            alt="Hanva"
            className="h-5 w-5 object-contain animate-pulse [animation-duration:1.8s]"
          />
        </div>
      </div>

      {/* Label & shimmer bar */}
      <div className="flex flex-col items-center gap-1.5 text-center">
        <p className="text-sm font-medium tracking-tight text-slate-700 dark:text-slate-200">
          {label}
        </p>
        {sublabel && (
          <p className="text-xs text-muted-foreground">{sublabel}</p>
        )}
        <div className="mt-1 h-1 w-24 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-slate-900 dark:bg-white animate-[pulse_1.2s_ease-in-out_infinite] translate-x-1/2" />
        </div>
      </div>
    </div>
  )
}
