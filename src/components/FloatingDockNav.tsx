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
    <nav
      aria-label="Navigasi bawah"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-canvas/90 backdrop-blur-md pb-safe"
    >
      <div className="max-w-sm mx-auto grid grid-cols-3 items-center h-14 px-4">
        {items.map((item) => {
          const isActive = activeId === item.id;
          return (
            <motion.button
              key={item.id}
              type="button"
              aria-label={item.label}
              title={item.label}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelect(item.id)}
              whileTap={{ scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30 }}
              className={`relative flex items-center justify-center h-11 cursor-pointer select-none transition-colors ${
                isActive ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="amanlintas-bottom-nav-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute w-14 h-9 rounded-pill bg-subtle border border-line/70 -z-10"
                />
              )}

              <motion.span
                animate={{ scale: isActive ? 1.06 : 1 }}
                transition={{ type: 'spring', stiffness: 480, damping: 26 }}
                className="relative z-10 flex items-center justify-center"
              >
                {item.icon}
              </motion.span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}
