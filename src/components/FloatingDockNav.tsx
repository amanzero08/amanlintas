import React from 'react';
import { motion } from 'motion/react';

export interface DockNavItem<T extends string> {
  id: T;
  label: string;
  icon: React.ReactNode;
}

interface FloatingDockNavProps<T extends string> {
  items: DockNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
}

export function FloatingDockNav<T extends string>({
  items,
  activeId,
  onSelect,
}: FloatingDockNavProps<T>) {
  return (
    <div
      style={{ bottom: 'max(0.85rem, env(safe-area-inset-bottom))' }}
      className="md:hidden fixed left-0 right-0 z-40 flex justify-center px-4 pointer-events-none"
    >
      <nav
        aria-label="Navigasi bawah"
        className="pointer-events-auto w-full max-w-sm grid grid-cols-3 gap-1 p-1.5 rounded-pill bg-canvas/85 backdrop-blur-xl border border-line-strong"
      >
        {items.map((item) => {
          const isActive = activeId === item.id;
          return (
            <motion.button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelect(item.id)}
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30 }}
              className={`relative flex flex-col items-center justify-center gap-0.5 w-full min-h-[48px] px-2 py-1.5 rounded-pill cursor-pointer select-none transition-colors ${
                isActive ? 'text-brand-fg' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="amanlintas-floating-dock-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-pill bg-brand -z-10"
                />
              )}

              <motion.span
                animate={{
                  scale: isActive ? 1.08 : 1,
                  y: isActive ? -1 : 0,
                }}
                transition={{ type: 'spring', stiffness: 480, damping: 26 }}
                className="relative z-10 flex items-center justify-center"
              >
                {item.icon}
              </motion.span>
              <span className="relative z-10 text-[10px] leading-none font-medium tracking-tight">
                {item.label}
              </span>
            </motion.button>
          );
        })}
      </nav>
    </div>
  );
}
