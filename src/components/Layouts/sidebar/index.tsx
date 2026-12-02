"use client";


import { cn } from "@/lib/utils";
import { useResponsive } from "@/hooks/use-responsive";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NAV_DATA } from "./data";
import { ArrowLeftIcon, ChevronUp } from "./icons";
import { MenuItem } from "./menu-item";
import { useSidebarContext } from "./sidebar-context";
import { useAuthEnhanced } from "@/hooks/use-auth-enhanced";
import { authenticatedFetch } from "@/lib/api-client";
import { db } from "@/lib/firebase";
import { collection, query, where, onSnapshot, Unsubscribe } from "firebase/firestore";

export function Sidebar() {
  const pathname = usePathname();
  const { setIsOpen, isOpen, isMobile, isTablet, isDesktop, toggleSidebar, variant } = useSidebarContext();
  const { device, isTouchDevice } = useResponsive();
  const { hasRole, user } = useAuthEnhanced();
  const [expandedItems, setExpandedItems] = useState<string[]>([]);
  const [collapsedSections, setCollapsedSections] = useState<string[]>(
    NAV_DATA.filter((s) => s.label !== 'MAIN MENU').map((s) => s.label)
  );
  const [misConfig, setMisConfig] = useState<any>(null);
  const [misConfigLoaded, setMisConfigLoaded] = useState(false);
  const [hasAccessibleSlips, setHasAccessibleSlips] = useState<boolean | null>(null);
  const [slipCheckDone, setSlipCheckDone] = useState(false);
  const [hasAccessibleLetters, setHasAccessibleLetters] = useState<boolean | null>(null);
  const [letterCheckDone, setLetterCheckDone] = useState(false);

  const toggleSection = (label: string) => {
    setCollapsedSections((prev) =>
      prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]
    );
  };

  const toggleExpanded = (title: string) => {
    setExpandedItems((prev) => (prev.includes(title) ? [] : [title]));
  };

  // Auto-close sidebar on mobile when route changes
  useEffect(() => {
    if (isMobile && isOpen) {
      setIsOpen(false);
    }
  }, [pathname, isMobile]);

  // Fetch MIS config for dynamic visibility
  useEffect(() => {
    if (user && !misConfigLoaded) {
      authenticatedFetch('/api/mis-config')
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setMisConfig(data.data);
          }
          setMisConfigLoaded(true);
        })
        .catch((err) => {
          console.error('Error fetching MIS config:', err);
          setMisConfigLoaded(true);
        });
    }
  }, [user, misConfigLoaded]);

  // Real-time listener for salary slip access changes
  // Hides/shows the Salary Slip tab instantly when admin toggles per-employee access
  useEffect(() => {
    if (!user) return;

    setSlipCheckDone(false);
    setHasAccessibleSlips(false); // Default to hidden until listener confirms

    const q = query(
      collection(db, 'salary-slips'),
      where('employeeId', '==', user.uid),
      where('accessGranted', '==', true),
    );

    const unsubscribe: Unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const count = snapshot.docs.length;
        console.log(`[Sidebar] Salary slip real-time: ${count} accessible slip(s)`);
        setHasAccessibleSlips(count > 0);
        setSlipCheckDone(true);
      },
      (error) => {
        console.error('[Sidebar] Salary slip listener error:', error);
        setHasAccessibleSlips(false);
        setSlipCheckDone(true);
      },
    );

    return () => { unsubscribe(); };
  }, [user]);

  // Real-time listener for relieving letter access changes
  // Hides/shows the Relieving Letter tab instantly when admin toggles per-employee access
  useEffect(() => {
    if (!user) return;

    setLetterCheckDone(false);
    setHasAccessibleLetters(false); // Default to hidden until listener confirms

    const q = query(
      collection(db, 'relieving-letters'),
      where('employeeId', '==', user.uid),
      where('accessGranted', '==', true),
    );

    const unsubscribe: Unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const count = snapshot.docs.length;
        console.log(`[Sidebar] Relieving letter real-time: ${count} accessible letter(s)`);
        setHasAccessibleLetters(count > 0);
        setLetterCheckDone(true);
      },
      (error) => {
        console.error('[Sidebar] Relieving letter listener error:', error);
        setHasAccessibleLetters(false);
        setLetterCheckDone(true);
      },
    );

    return () => { unsubscribe(); };
  }, [user]);

  useEffect(() => {
    // Keep collapsible open when its subpage is active
    NAV_DATA.some((section) => {
      return section.items.some((item) => {
        if (item.items && item.items.length > 0) {
          return item.items.some((subItem: any) => {
            if (subItem.url === pathname) {
              if (!expandedItems.includes(item.title)) {
                toggleExpanded(item.title);
              }
              return true;
            }
            return false;
          });
        }
        return false;
      });
    });
  }, [pathname]);

  // Mobile drawer: finger-tracked drag + spring snap (see .mobile-drawer in CSS)
  const panelRef = useRef<HTMLElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const DRAWER_TRANSITION = "transform 260ms cubic-bezier(0.32, 0.72, 0, 1)";

  const settleDrawer = (open: boolean, width: number) => {
    const el = panelRef.current;
    if (el) {
      // Animate inline to the target, then hand back to the class so no inline residue is left
      el.style.transition = DRAWER_TRANSITION;
      el.style.transform = open ? "translateX(0px)" : `translateX(-${width}px)`;
      const clear = () => {
        el.style.transition = "";
        el.style.transform = "";
        el.removeEventListener("transitionend", clear);
      };
      el.addEventListener("transitionend", clear, { once: true });
      setTimeout(clear, 400);
    }
    const scrim = scrimRef.current;
    if (scrim) {
      scrim.style.transition = "opacity 260ms ease-out";
      scrim.style.opacity = open ? "1" : "0";
      setTimeout(() => {
        scrim.style.transition = "";
        scrim.style.opacity = "";
      }, 400);
    }
    setIsOpen(open);
  };

  const startDrawerDrag = (e: React.PointerEvent) => {
    if (!isMobile || e.pointerType === "mouse") return;
    const el = panelRef.current;
    if (!el) return;

    const width = el.offsetWidth || 290;
    const startX = e.clientX;
    const startY = e.clientY;
    const base = isOpen ? 0 : -width;
    let dragging = false;
    let lastX = startX;
    let lastT = performance.now();
    let vx = 0; // px per ms

    const clamp = (v: number) => Math.min(0, Math.max(-width, v));

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      if (!dragging) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          cleanup(); // vertical intent: let the nav scroll
          return;
        }
        dragging = true;
        el.style.transition = "none";
        if (scrimRef.current) scrimRef.current.style.transition = "none";
      }

      const now = performance.now();
      const dt = now - lastT || 16;
      vx = (ev.clientX - lastX) / dt;
      lastX = ev.clientX;
      lastT = now;

      const offset = clamp(base + dx);
      el.style.transform = `translateX(${offset}px)`;
      if (scrimRef.current) {
        scrimRef.current.style.opacity = String(1 + offset / width);
      }
    };

    const onUp = () => {
      cleanup();
      if (!dragging) return;

      const offset = clamp(base + (lastX - startX));
      const progress = 1 + offset / width;
      // Ignore stale velocity if the finger paused before lifting
      const velocity = performance.now() - lastT > 80 ? 0 : vx;
      // Fling beats position; otherwise snap past ~35% open
      const open =
        velocity > 0.35 ? true : velocity < -0.35 ? false : progress > 0.35;
      settleDrawer(open, width);

      // A drag must not also click the nav item underneath the finger
      const swallow = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(
        () => window.removeEventListener("click", swallow, { capture: true }),
        350
      );
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const getSidebarWidth = () => {
    if (variant === 'mobile') return "";
    if (variant === 'tablet') return isOpen ? 'w-64' : 'w-0';
    return isOpen ? 'w-[290px]' : 'w-0';
  };

  const getSidebarClasses = () => {
    const baseClasses = "overflow-hidden border-r border-gray-100 bg-white dark:border-white/[0.06] dark:bg-[#1c1c1e]";

    if (variant === 'mobile') {
      return cn(
        baseClasses,
        "mobile-drawer fixed inset-y-0 left-0 z-50 w-[85vw] max-w-[290px]",
        isOpen ? "translate-x-0" : "-translate-x-full"
      );
    }

    if (variant === 'tablet') {
      return cn(
        baseClasses,
        "sticky top-0 h-screen transition-all duration-200 ease-in-out",
        getSidebarWidth()
      );
    }

    return cn(
      baseClasses,
      "sticky top-0 h-screen max-w-[290px] transition-all duration-200 ease-in-out",
      getSidebarWidth()
    );
  };

  return (
    <>
      {/* Mobile overlay - fades with the drag instead of appearing late */}
      {isMobile && (
        <div
          ref={scrimRef}
          className={cn(
            "fixed inset-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity duration-300",
            isOpen ? "opacity-100" : "pointer-events-none opacity-0"
          )}
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left-edge gesture zone: swipe right from the screen edge to open */}
      {isMobile && !isOpen && (
        <div
          className="fixed inset-y-0 left-0 z-[45] w-5 touch-pan-y"
          onPointerDown={startDrawerDrag}
          aria-hidden="true"
        />
      )}

      <aside
        ref={panelRef}
        className={getSidebarClasses()}
        aria-label="Main navigation"
        aria-hidden={!isOpen && variant !== 'tablet'}
        inert={!isOpen && variant !== 'tablet'}
        onPointerDown={startDrawerDrag}
      >
        <div className="flex h-full flex-col py-6 pl-6 pr-2 md:py-10 md:pl-[25px] md:pr-[7px]">
          {/* Header */}
          <div className="relative pr-4.5">
            {/* Tablet open button - shown when sidebar is closed */}
            {isTablet && !isOpen && (
              <button
                onClick={toggleSidebar}
                className={cn(
                  "absolute right-4.5 top-1/2 -translate-y-1/2",
                  // Touch-optimized sizing
                  "min-h-[44px] min-w-[44px] flex items-center justify-center"
                )}
                aria-label="Open Menu"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
          </div>

          {/* Logo */}
          <div className="px-3.5" style={{ marginBottom: '-1rem' }}>
            <img 
              src="/images/go.png" 
              alt="Logo" 
              className="h-auto w-full dark:hidden"
              style={{ maxWidth: '167px' }}
            />
            <img 
              src="/images/go dark.png" 
              alt="Logo" 
              className="h-auto w-full hidden dark:block"
              style={{ maxWidth: '167px' }}
            />
          </div>

          {/* Navigation */}
          <div className={cn(
            "mt-6 flex-1 overflow-y-scroll overscroll-contain pr-3 custom-sidebar-scrollbar",
            "md:mt-10",
            "pb-20 md:pb-0"
          )}>
            {NAV_DATA.map((section) => {
              // Filter items based on role and mobile visibility
              const visibleItems = section.items.filter((item: any) => {
                // Filter out items hidden on mobile
                if (isMobile && item.hideOnMobile) {
                  return false;
                }
                // Handle dynamic visibility for MIS Tracker
                if (item.dynamicVisibility && item.url === '/mis-tracker') {
                  if (!misConfigLoaded) return false;
                  return misConfig?.hasSheetAccess || false;
                }
                // Handle dynamic visibility for Salary Slip — hidden if user has no accessible slips
                if (item.dynamicVisibility && item.url === '/salary-slip') {
                  return slipCheckDone && hasAccessibleSlips === true;
                }
                // Handle dynamic visibility for Relieving Letter — hidden if user has no accessible letters
                if (item.dynamicVisibility && item.url === '/relieving-letter') {
                  return letterCheckDone && hasAccessibleLetters === true;
                }
                // Filter out items that require specific roles
                if (item.requiresRole) {
                  return hasRole(item.requiresRole);
                }
                return true;
              });

              // Don't render the section if there are no visible items
              if (visibleItems.length === 0) {
                return null;
              }

              const isSectionCollapsed = collapsedSections.includes(section.label);

              return (
              <div key={section.label} className="mb-6">
                {/* Section header */}
                <button
                  onClick={() => toggleSection(section.label)}
                  className={cn(
                    "mb-4 flex w-full items-center justify-between",
                    "text-sm font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500",
                    "hover:text-gray-600 dark:hover:text-gray-300 transition-colors duration-200",
                    variant === 'tablet' && !isOpen && "hidden"
                  )}
                  aria-expanded={!isSectionCollapsed}
                >
                  <span>{section.label}</span>
                  <ChevronUp
                    className={cn(
                      "size-4 transition-transform duration-200",
                      isSectionCollapsed && "rotate-180"
                    )}
                    aria-hidden="true"
                  />
                </button>

                {!isSectionCollapsed && (
                <nav role="navigation" aria-label={section.label}>
                  <ul className="space-y-0.5">
                    {visibleItems.map((item: any) => {
                        // Filter subitems based on role requirements
                        const filteredSubItems = item.items.filter((subItem: any) => {
                          if (subItem.requiresRole) {
                            return hasRole(subItem.requiresRole);
                          }
                          return true;
                        });

                        const menuItemContent = (
                          <li key={item.title}>
                            {filteredSubItems.length ? (
                              <div>
                                <MenuItem
                                  isActive={filteredSubItems.some(
                                    ({ url }: any) => url === pathname,
                                  )}
                                  onClick={() => toggleExpanded(item.title)}
                                  className={cn(
                                  // Touch-optimized sizing
                                  isTouchDevice && "min-h-[44px]",
                                  // Tablet condensed state
                                  variant === 'tablet' && !isOpen && "justify-center px-2"
                                )}
                              >
                                <item.icon
                                  className={cn(
                                    "size-5 shrink-0",
                                    variant === 'tablet' && !isOpen && "size-5"
                                  )}
                                  aria-hidden="true"
                                />

                                <span className={cn(
                                  variant === 'tablet' && !isOpen && "hidden"
                                )}>{item.title}</span>
                                {(variant !== 'tablet' || isOpen) && filteredSubItems.length > 0 && (
                                  <ChevronUp
                                    className={cn(
                                      "ml-auto rotate-180 transition-transform duration-200",
                                      expandedItems.includes(item.title) && "rotate-0",
                                      variant === 'tablet' && !isOpen && "hidden"
                                    )}
                                    aria-hidden="true"
                                  />
                                )}
                              </MenuItem>

                              {/* Submenu */}
                              {expandedItems.includes(item.title) && (variant !== 'tablet' || isOpen) && (
                                <ul className="ml-9 mr-0 space-y-1.5 pb-[15px] pr-0 pt-2" role="menu">
                                  {filteredSubItems.map((subItem: any) => (
                                    <li key={subItem.title} role="none">
                                      <MenuItem
                                        as="link"
                                        href={subItem.url}
                                        isActive={pathname === subItem.url}
                                        className={cn(
                                          // Touch-optimized sizing
                                          isTouchDevice && "min-h-[44px]"
                                        )}
                                      >
                                        <span>{subItem.title}</span>
                                      </MenuItem>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ) : (
                            (() => {
                              const href = "url" in item ? item.url + "" : "/" + item.title.toLowerCase().split(" ").join("-");

                              return (
                                <MenuItem
                                  className={cn(
                                    "flex items-center gap-3 py-2.5",
                                    // Touch-optimized sizing
                                    isTouchDevice && "min-h-[44px]",
                                    // Tablet condensed state
                                    variant === 'tablet' && !isOpen && "justify-center px-2"
                                  )}
                                  as="link"
                                  href={href}
                                  isActive={pathname === href}
                                >
                                  <item.icon
                                    className={cn(
                                      "size-5 shrink-0",
                                      variant === 'tablet' && !isOpen && "size-5"
                                    )}
                                    aria-hidden="true"
                                  />

                                  <span className={cn(
                                    variant === 'tablet' && !isOpen && "hidden"
                                  )}>{item.title}</span>
                                </MenuItem>
                              );
                            })()
                          )}
                        </li>
                      );

                      return menuItemContent;
                    })}
                  </ul>
                </nav>
                )}
              </div>
            );
            })}
          </div>
        </div>
      </aside>
    </>
  );
}
