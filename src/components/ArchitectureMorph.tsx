import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { ArrowDown, Layers } from 'lucide-react';
import {
  ARCH_FLOWS,
  ARCH_LAYERS,
  ARCH_NODE_MAP,
  ARCH_NODES,
  type ArchNode,
} from '../data/architectureMorphData';
import { useThemePreference } from '../context/ThemePreferenceContext';

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => { finished?: Promise<unknown> };
};

function canRunViewTransition(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return false;
  return typeof (document as DocumentWithViewTransition).startViewTransition === 'function';
}

export function ArchitectureMorph() {
  const { isDark } = useThemePreference();
  const [flow, setFlow] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeFlow = useMemo(
    () => (flow ? ARCH_FLOWS.find((item) => item.id === flow) ?? null : null),
    [flow],
  );

  const selectedNode: ArchNode | null = selectedNodeId
    ? ARCH_NODE_MAP[selectedNodeId] ?? null
    : null;

  const nodesByLayer = useMemo(() => {
    const grouped = new Map<string, ArchNode[]>();
    for (const layer of ARCH_LAYERS) {
      grouped.set(layer.id, []);
    }
    for (const node of ARCH_NODES) {
      grouped.get(node.layer)?.push(node);
    }
    return grouped;
  }, []);

  const switchFlow = useCallback((nextKey: string | null) => {
    if (nextKey === flow) return;
    if (!canRunViewTransition()) {
      setFlow(nextKey);
      return;
    }
    const doc = document as DocumentWithViewTransition;
    doc.startViewTransition?.(() => {
      flushSync(() => setFlow(nextKey));
    });
  }, [flow]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const total = ARCH_FLOWS.length + 1;
    const currentIndex = activeFlow
      ? ARCH_FLOWS.findIndex((item) => item.id === activeFlow.id) + 1
      : 0;
    let nextIndex = -1;

    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % total;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + total) % total;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = total - 1;

    if (nextIndex === -1) return;
    e.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    const nextFlowId = nextIndex === 0 ? null : ARCH_FLOWS[nextIndex - 1].id;
    switchFlow(nextFlowId);
  };

  return (
    <div
      data-arch-theme={isDark ? 'dark' : 'light'}
      className="mj-arch-morph w-full max-w-5xl mx-auto px-3 sm:px-4 py-4 sm:py-6 rounded-[var(--radius-card)] bg-[var(--arch-canvas)] text-[var(--arch-ink)] border border-[var(--arch-line)] shadow-[var(--shadow-tactile-card)]"
    >
      <header className="space-y-1.5">
        <div className="flex items-center gap-2 text-[var(--arch-accent)]">
          <Layers className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span className="text-[12px] font-semibold tracking-[0.04em] uppercase">
            Khusus Superadmin
          </span>
        </div>
        <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] leading-tight">
          Arsitektur MoraJaws
        </h1>
        <p className="text-[14px] text-[var(--arch-muted)] leading-relaxed">
          Pilih alur kerja untuk melihat urutan komponen aplikasi secara langsung. Ketuk komponen untuk membaca fungsinya.
        </p>
      </header>

      <nav
        aria-label="Alur kerja"
        onKeyDown={handleTabKeyDown}
        className="flex flex-wrap gap-2 mt-5 mb-6"
      >
        <button
          ref={(el) => {
            tabRefs.current[0] = el;
          }}
          type="button"
          aria-pressed={activeFlow === null}
          onClick={() => switchFlow(null)}
          className={`min-h-[44px] px-3.5 py-2 rounded-[var(--radius-control)] border text-[13.5px] font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--arch-accent)] ${
            activeFlow === null
              ? 'bg-[var(--arch-accent)] border-[var(--arch-accent)] text-white shadow-[var(--shadow-tactile-primary)]'
              : 'bg-[var(--arch-card)] border-[var(--arch-line)] text-[var(--arch-ink)] hover:bg-[var(--arch-hover)]'
          }`}
        >
          Semua Lapisan
        </button>

        {ARCH_FLOWS.map((item, idx) => {
          const active = activeFlow?.id === item.id;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[idx + 1] = el;
              }}
              type="button"
              aria-pressed={active}
              onClick={() => switchFlow(item.id)}
              className={`min-h-[44px] px-3.5 py-2 rounded-[var(--radius-control)] border text-[13.5px] font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--arch-accent)] ${
                active
                  ? 'bg-[var(--arch-accent)] border-[var(--arch-accent)] text-white shadow-[var(--shadow-tactile-primary)]'
                  : 'bg-[var(--arch-card)] border-[var(--arch-line)] text-[var(--arch-ink)] hover:bg-[var(--arch-hover)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {activeFlow === null ? (
        <section
          aria-label="Peta lapisan sistem"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {ARCH_LAYERS.map((layer) => {
            const layerNodes = nodesByLayer.get(layer.id) ?? [];
            return (
              <div key={layer.id} className="min-w-0 flex flex-col gap-2">
                <div className="pb-1">
                  <h2 className="font-display text-[13px] font-semibold text-[var(--arch-ink)]">
                    {layer.label}
                  </h2>
                  <p className="text-[12px] text-[var(--arch-muted)] leading-snug mt-0.5">
                    {layer.description}
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  {layerNodes.map((node) => {
                    const isSelected = selectedNodeId === node.id;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        aria-current={isSelected ? 'true' : undefined}
                        style={{ viewTransitionName: node.viewTransitionName }}
                        onClick={() => setSelectedNodeId(node.id)}
                        className={`w-full min-h-[44px] px-3 py-2.5 text-left rounded-[var(--radius-control)] border bg-[var(--arch-card)] text-[var(--arch-ink)] font-semibold text-[13.5px] leading-snug cursor-pointer transition-colors hover:bg-[var(--arch-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--arch-accent)] break-words ${
                          isSelected
                            ? 'border-[var(--arch-accent)] shadow-[inset_4px_0_0_var(--arch-accent)]'
                            : 'border-[var(--arch-line)] shadow-[var(--shadow-tactile-control)]'
                        }`}
                      >
                        {node.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <section aria-label={`Urutan alur ${activeFlow.label}`} className="space-y-4">
          <p className="text-[13.5px] text-[var(--arch-muted)]">
            {activeFlow.description}
          </p>
          <ol className="list-none p-0 m-0 max-w-[540px] flex flex-col">
            {activeFlow.steps.map((step, index) => {
              const node = ARCH_NODE_MAP[step.nodeId];
              if (!node) return null;
              const isSelected = selectedNodeId === node.id;
              return (
                <li key={`${activeFlow.id}-${step.nodeId}-${index}`} className="flex flex-col">
                  {index > 0 && (
                    <div
                      aria-hidden="true"
                      className="flex items-center justify-center py-1.5 text-[var(--arch-accent)]"
                    >
                      <ArrowDown className="w-4 h-4" strokeWidth={2.2} />
                    </div>
                  )}
                  <button
                    type="button"
                    aria-current={isSelected ? 'true' : undefined}
                    style={{ viewTransitionName: node.viewTransitionName }}
                    onClick={() => setSelectedNodeId(node.id)}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 text-left rounded-[var(--radius-control)] border bg-[var(--arch-card)] text-[var(--arch-ink)] cursor-pointer transition-colors hover:bg-[var(--arch-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--arch-accent)] break-words ${
                      isSelected
                        ? 'border-[var(--arch-accent)] shadow-[inset_4px_0_0_var(--arch-accent)]'
                        : 'border-[var(--arch-line)] shadow-[var(--shadow-tactile-control)]'
                    }`}
                  >
                    <span className="flex items-baseline gap-2 min-w-0">
                      <span className="font-mono text-[11.5px] font-semibold text-[var(--arch-accent)] shrink-0 tabular-nums">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="font-semibold text-[14px] leading-snug break-words">
                        {node.label}
                      </span>
                    </span>
                    <small className="block mt-1 pl-6 text-[12.5px] font-normal text-[var(--arch-muted)] leading-snug">
                      {step.note}
                    </small>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <div
        aria-live="polite"
        className="mt-6 pt-4 border-t border-[var(--arch-line)] space-y-1.5 min-w-0"
      >
        {selectedNode ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-[15px] font-semibold text-[var(--arch-ink)] break-words">
                {selectedNode.label}
              </h3>
              <span className="text-[12px] font-medium text-[var(--arch-accent)]">
                Akses: {selectedNode.roleScope}
              </span>
            </div>
            <p className="text-[13.5px] text-[var(--arch-muted)] leading-relaxed">
              {selectedNode.summary}
            </p>
            <p className="font-mono text-[12px] text-[var(--arch-muted)] break-all">
              Sumber: {selectedNode.refPath}
            </p>
          </>
        ) : (
          <p className="text-[13.5px] text-[var(--arch-muted)]">
            Ketuk komponen untuk melihat fungsinya.
          </p>
        )}
      </div>
    </div>
  );
}
