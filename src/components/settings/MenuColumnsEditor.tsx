import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, RotateCcw, Save } from 'lucide-react';
import {
  ROLE_LABELS,
  ROLE_MENUS,
  ROLE_MENU_SLOTS,
  buildOrderedMenuPrefsForRole,
  getSlotIdForMenu,
  type MenuSlotId,
} from '../../config/navigation';
import {
  ALL_APP_ROLES,
  DEFAULT_WO_COLUMNS,
  MENU_CONFIG_V2_KEY,
  buildDefaultColumnConfig,
  buildDefaultMenuConfig,
  serializeMenuConfigV2,
  upsertSettingValue,
} from '../../lib/settingsOps';
import type {
  AppRole,
  MenuPreferenceItem,
  RoleColumnConfigMap,
  RoleMenuConfigMap,
  WorkOrderColumnKey,
} from '../../types/app';

interface MenuColumnsEditorProps {
  menuConfig: RoleMenuConfigMap;
  columnConfig: RoleColumnConfigMap;
  canEdit: boolean;
  actorUserId: string | null;
  onSaved: (nextMenu: RoleMenuConfigMap, nextColumn: RoleColumnConfigMap) => void;
  onFeedback: (kind: 'success' | 'error', text: string) => void;
}

export function MenuColumnsEditor({
  menuConfig,
  columnConfig,
  canEdit,
  actorUserId,
  onSaved,
  onFeedback,
}: MenuColumnsEditorProps) {
  const [selectedRole, setSelectedRole] = useState<AppRole>('superadmin');
  const [draftMenu, setDraftMenu] = useState<RoleMenuConfigMap>(() => ({
    superadmin: buildOrderedMenuPrefsForRole('superadmin', menuConfig.superadmin),
    dispatch: buildOrderedMenuPrefsForRole('dispatch', menuConfig.dispatch),
    leader: buildOrderedMenuPrefsForRole('leader', menuConfig.leader),
    installer: buildOrderedMenuPrefsForRole('installer', menuConfig.installer),
  }));
  const [draftColumn, setDraftColumn] = useState<RoleColumnConfigMap>(() => columnConfig);
  const [savingMenu, setSavingMenu] = useState(false);
  const [savingCol, setSavingCol] = useState(false);

  useEffect(() => {
    setDraftMenu({
      superadmin: buildOrderedMenuPrefsForRole('superadmin', menuConfig.superadmin),
      dispatch: buildOrderedMenuPrefsForRole('dispatch', menuConfig.dispatch),
      leader: buildOrderedMenuPrefsForRole('leader', menuConfig.leader),
      installer: buildOrderedMenuPrefsForRole('installer', menuConfig.installer),
    });
  }, [menuConfig]);

  const menuMetaMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of ROLE_MENUS[selectedRole]) {
      map.set(m.id, m.label);
    }
    return map;
  }, [selectedRole]);

  const columnLabelMap = useMemo(() => {
    const map = new Map<WorkOrderColumnKey, string>();
    for (const c of DEFAULT_WO_COLUMNS) {
      map.set(c.key, c.label);
    }
    return map;
  }, []);

  const currentMenus = draftMenu[selectedRole] ?? [];
  const currentSlots = ROLE_MENU_SLOTS[selectedRole];
  const currentCols = draftColumn[selectedRole] ?? [];

  const groupedMenus = useMemo(() => {
    const map = new Map<MenuSlotId, MenuPreferenceItem[]>();
    for (const slot of currentSlots) {
      map.set(slot.id, []);
    }
    for (const item of currentMenus) {
      const slotId = getSlotIdForMenu(selectedRole, item.id);
      const bucket = map.get(slotId);
      if (bucket) bucket.push(item);
    }
    return map;
  }, [currentMenus, currentSlots, selectedRole]);

  const updateSlotMenus = (slotId: MenuSlotId, nextSlotItems: MenuPreferenceItem[]) => {
    setDraftMenu((prev) => {
      const existing = buildOrderedMenuPrefsForRole(selectedRole, prev[selectedRole]);
      const rebuilt: MenuPreferenceItem[] = [];
      for (const slot of ROLE_MENU_SLOTS[selectedRole]) {
        if (slot.id === slotId) {
          rebuilt.push(...nextSlotItems);
        } else {
          rebuilt.push(
            ...existing.filter((item) => getSlotIdForMenu(selectedRole, item.id) === slot.id),
          );
        }
      }
      return { ...prev, [selectedRole]: rebuilt };
    });
  };

  const moveMenuInSlot = (slotId: MenuSlotId, index: number, delta: -1 | 1) => {
    if (!canEdit) return;
    const slotList = [...(groupedMenus.get(slotId) ?? [])];
    const target = index + delta;
    if (target < 0 || target >= slotList.length) return;
    const tmp = slotList[index];
    slotList[index] = slotList[target];
    slotList[target] = tmp;
    updateSlotMenus(slotId, slotList);
  };

  const toggleMenuVisible = (id: string) => {
    if (!canEdit) return;
    if (selectedRole === 'superadmin' && id === 'pengaturan') return;
    setDraftMenu((prev) => {
      const list = prev[selectedRole];
      const next = list.map((item) => (item.id === id ? { ...item, visible: !item.visible } : item));
      if (!next.some((i) => i.visible)) return prev;
      return { ...prev, [selectedRole]: next };
    });
  };

  const moveColumn = (index: number, delta: -1 | 1) => {
    if (!canEdit) return;
    const target = index + delta;
    if (target < 0 || target >= currentCols.length) return;
    setDraftColumn((prev) => {
      const list = [...prev[selectedRole]];
      const tmp = list[index];
      list[index] = list[target];
      list[target] = tmp;
      return { ...prev, [selectedRole]: list };
    });
  };

  const toggleColumnVisible = (key: WorkOrderColumnKey) => {
    if (!canEdit) return;
    setDraftColumn((prev) => {
      const list = prev[selectedRole];
      const next = list.map((item) =>
        item.key === key ? { ...item, visible: !item.visible } : item,
      );
      if (!next.some((i) => i.visible)) return prev;
      return { ...prev, [selectedRole]: next };
    });
  };

  const handleResetMenu = () => {
    if (!canEdit) return;
    const defaults = buildDefaultMenuConfig();
    setDraftMenu((prev) => ({ ...prev, [selectedRole]: defaults[selectedRole] }));
  };

  const handleResetColumns = () => {
    if (!canEdit) return;
    const defaults = buildDefaultColumnConfig();
    setDraftColumn((prev) => ({ ...prev, [selectedRole]: defaults[selectedRole] }));
  };

  const handleSaveMenu = async () => {
    if (!canEdit || savingMenu) return;
    setSavingMenu(true);
    const payload = serializeMenuConfigV2(draftMenu);
    const res = await upsertSettingValue(
      MENU_CONFIG_V2_KEY,
      payload,
      actorUserId,
      'update_menu_config_v2',
    );
    setSavingMenu(false);
    if (!res.ok) {
      onFeedback('error', `Gagal menyimpan urutan menu: ${res.error}`);
      return;
    }
    onSaved(payload.roles, draftColumn);
    onFeedback('success', 'Urutan dan visibilitas menu per peran disimpan (versi 2).');
  };

  const handleSaveColumns = async () => {
    if (!canEdit || savingCol) return;
    setSavingCol(true);
    const res = await upsertSettingValue(
      'column_config',
      draftColumn,
      actorUserId,
      'update_column_config',
    );
    setSavingCol(false);
    if (!res.ok) {
      onFeedback('error', `Gagal menyimpan kolom tabel: ${res.error}`);
      return;
    }
    onSaved(draftMenu, draftColumn);
    onFeedback('success', 'Urutan dan visibilitas kolom Tiket WO per peran disimpan ke settings.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-secondary border border-border rounded-[6px]">
          {ALL_APP_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setSelectedRole(role)}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] whitespace-nowrap cursor-pointer ${
                selectedRole === role
                  ? 'bg-white text-primary border border-border'
                  : 'text-ink-secondary hover:text-ink border border-transparent'
              }`}
            >
              {ROLE_LABELS[role]}
            </button>
          ))}
        </div>
        {!canEdit && (
          <p className="text-[12px] text-ink-secondary">
            Mode baca saja. Hanya Superadmin yang dapat mengubah tata letak menu dan kolom.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Menu per Peran */}
        <section className="bg-white border border-border rounded-[6px] overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold text-ink">
                Menu Navigasi · {ROLE_LABELS[selectedRole]}
              </h3>
              <p className="text-[12px] text-ink-secondary">
                Urutan hanya dapat diubah di dalam level atau grup masing-masing (konfigurasi v2).
              </p>
            </div>
            {canEdit && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResetMenu}
                  className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveMenu()}
                  disabled={savingMenu}
                  className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{savingMenu ? 'Menyimpan...' : 'Simpan Menu'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="max-h-[460px] overflow-y-auto divide-y divide-border">
            {currentSlots.map((slot) => {
              const slotItems = groupedMenus.get(slot.id) ?? [];
              if (slotItems.length === 0) return null;
              return (
                <div key={slot.id}>
                  {currentSlots.length > 1 && (
                    <div className="px-4 py-2 bg-secondary/70 border-b border-border text-[11px] font-semibold text-ink-secondary uppercase tracking-wide">
                      {slot.isAccordion ? `▸ ${slot.label}` : slot.label}
                    </div>
                  )}
                  <div className="divide-y divide-secondary">
                    {slotItems.map((item, idx) => {
                      const lockedVisible = selectedRole === 'superadmin' && item.id === 'pengaturan';
                      return (
                        <div
                          key={item.id}
                          className={`px-4 py-2 flex items-center justify-between gap-3 hover:bg-hover ${
                            slot.isAccordion ? 'pl-7' : ''
                          }`}
                        >
                          <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={item.visible}
                              disabled={!canEdit || lockedVisible}
                              onChange={() => toggleMenuVisible(item.id)}
                              className="w-4 h-4 accent-primary"
                            />
                            <span className="text-[12px] text-ink-secondary tabular-nums w-6">
                              {idx + 1}.
                            </span>
                            <span
                              className={`text-[13px] truncate ${
                                item.visible ? 'text-ink font-medium' : 'text-ink-secondary line-through'
                              }`}
                            >
                              {menuMetaMap.get(item.id) || item.id}
                            </span>
                          </label>

                          {canEdit && slotItems.length > 1 && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label={`Naikkan ${menuMetaMap.get(item.id) || item.id}`}
                                disabled={idx === 0}
                                onClick={() => moveMenuInSlot(slot.id, idx, -1)}
                                className="w-7 h-7 inline-flex items-center justify-center border border-border rounded-[4px] bg-white hover:bg-hover disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5 text-ink" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                aria-label={`Turunkan ${menuMetaMap.get(item.id) || item.id}`}
                                disabled={idx === slotItems.length - 1}
                                onClick={() => moveMenuInSlot(slot.id, idx, 1)}
                                className="w-7 h-7 inline-flex items-center justify-center border border-border rounded-[4px] bg-white hover:bg-hover disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5 text-ink" strokeWidth={1.75} />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Kolom Tiket WO per Peran */}
        <section className="bg-white border border-border rounded-[6px] overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold text-ink">
                Kolom Tiket WO · {ROLE_LABELS[selectedRole]}
              </h3>
              <p className="text-[12px] text-ink-secondary">
                Menentukan urutan dan kolom bawaan pada tabel Tiket WO untuk peran ini.
              </p>
            </div>
            {canEdit && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResetColumns}
                  className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveColumns()}
                  disabled={savingCol}
                  className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{savingCol ? 'Menyimpan...' : 'Simpan Kolom'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="divide-y divide-secondary max-h-[460px] overflow-y-auto">
            {currentCols.map((col, idx) => (
              <div
                key={col.key}
                className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-hover"
              >
                <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={col.visible}
                    disabled={!canEdit}
                    onChange={() => toggleColumnVisible(col.key)}
                    className="w-4 h-4 accent-primary"
                  />
                  <span className="text-[12px] text-ink-secondary tabular-nums w-6">{idx + 1}.</span>
                  <span
                    className={`text-[13px] truncate ${
                      col.visible ? 'text-ink font-medium' : 'text-ink-secondary line-through'
                    }`}
                  >
                    {columnLabelMap.get(col.key) || col.key}
                  </span>
                </label>

                {canEdit && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Naikkan ${columnLabelMap.get(col.key) || col.key}`}
                      disabled={idx === 0}
                      onClick={() => moveColumn(idx, -1)}
                      className="w-7 h-7 inline-flex items-center justify-center border border-border rounded-[4px] bg-white hover:bg-hover disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5 text-ink" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Turunkan ${columnLabelMap.get(col.key) || col.key}`}
                      disabled={idx === currentCols.length - 1}
                      onClick={() => moveColumn(idx, 1)}
                      className="w-7 h-7 inline-flex items-center justify-center border border-border rounded-[4px] bg-white hover:bg-hover disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-ink" strokeWidth={1.75} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
