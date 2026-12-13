import type {
  CombatAction,
  CombatSnapshot,
  DungeonSnapshot,
  EventKind,
  InventoryResult,
  QuestView,
  ShopCatalog,
  WorldSnapshot,
} from '@hexrealms/game-contracts';
import { createHexRenderer, type HexRendererHandle } from '@hexrealms/game-renderer';
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { ApiClientError } from '../api/client';
import { type AmbientMood, playSound, setAmbientMood, startAmbientAudio } from '../audio/sfx';
import { AudioToggle } from '../components/AudioToggle';
import { CharacterPanel } from '../components/CharacterPanel';
import { CombatView } from '../components/CombatView';
import { DungeonView } from '../components/DungeonView';
import { NpcPanel } from '../components/NpcPanel';
import { QuestPanel } from '../components/QuestPanel';
import { ShopPanel } from '../components/ShopPanel';
import type { MessageKey } from '../i18n/messages';
import { t } from '../i18n/translator';
import { useSession } from '../session/SessionProvider';
import { rendererPalette } from '../theme';

interface SelectedEvent {
  readonly eventId: string;
  readonly kind: EventKind;
  readonly coord: { q: number; r: number };
}

function errorText(cause: unknown): string {
  const code = cause instanceof ApiClientError ? cause.code : 'UNKNOWN';
  return t('world.loadError', { code });
}

export function WorldPage() {
  const { worldId } = useParams<{ worldId: string }>();
  const { client } = useSession();
  const containerRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const dungeonPanelRef = useRef<HTMLDivElement>(null);
  const [dungeonInsets, setDungeonInsets] = useState({ top: 0, bottom: 0 });
  const rendererRef = useRef<HexRendererHandle | null>(null);
  const snapshotRef = useRef<WorldSnapshot | null>(null);
  const busyRef = useRef(false);
  const [snapshot, setSnapshot] = useState<WorldSnapshot | null>(null);
  const [dungeon, setDungeon] = useState<DungeonSnapshot | null>(null);
  const [combat, setCombat] = useState<CombatSnapshot | null>(null);
  const [inventory, setInventory] = useState<InventoryResult | null>(null);
  const [shop, setShop] = useState<ShopCatalog | null>(null);
  const [showShop, setShowShop] = useState(false);
  const [quests, setQuests] = useState<QuestView[] | null>(null);
  const [showQuests, setShowQuests] = useState(false);
  const [showNpc, setShowNpc] = useState(false);
  const [showInventory, setShowInventory] = useState(false);
  const [showEvents, setShowEvents] = useState(false);
  const [showCharacter, setShowCharacter] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<SelectedEvent | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((next: WorldSnapshot) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  useEffect(() => {
    if (!worldId) return;
    let cancelled = false;
    Promise.all([
      client.getWorld(worldId),
      client.getActiveDungeon(worldId),
      client.getInventory(worldId),
      client.getActiveCombat(worldId),
    ])
      .then(([next, active, inv, activeCombat]) => {
        if (cancelled) return;
        apply(next);
        setDungeon(active.dungeon);
        setInventory(inv);
        setCombat(activeCombat.combat);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(errorText(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [apply, client, worldId]);

  const currentTerrain = snapshot?.cells.find(
    (cell) => cell.coord.q === snapshot.position.q && cell.coord.r === snapshot.position.r,
  )?.terrain;

  useEffect(() => {
    const unlock = () => startAmbientAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    if (!currentTerrain) return;
    const mood: AmbientMood =
      currentTerrain === 'water' || currentTerrain === 'mountain' || currentTerrain === 'hills'
        ? currentTerrain
        : currentTerrain === 'forest'
          ? 'forest'
          : 'plains';
    setAmbientMood(mood);
  }, [currentTerrain]);

  const move = useCallback(
    async (q: number, r: number) => {
      const current = snapshotRef.current;
      if (!current || busyRef.current) return;
      if (!current.legalMoves.some((item) => item.q === q && item.r === r)) return;

      busyRef.current = true;
      setBusy(true);
      setError(null);
      try {
        const next = await client.move(current.worldId, {
          commandId: crypto.randomUUID(),
          expectedRevision: current.revision,
          to: { q, r },
        });
        apply(next);
        playSound('move');
        setNotice(null);
      } catch (cause) {
        if (cause instanceof ApiClientError && cause.code === 'REVISION_CONFLICT') {
          const fresh = await client.getWorld(current.worldId).catch(() => null);
          if (fresh) {
            apply(fresh);
            setNotice(t('world.conflict'));
          } else {
            setError(errorText(cause));
          }
        } else {
          setError(errorText(cause));
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [apply, client],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || dungeon || combat) return;
    const handle = createHexRenderer(container, rendererPalette);
    rendererRef.current = handle;
    const off = handle.onCellClick((coord) => {
      const current = snapshotRef.current;
      if (!current) return;
      const enemy = current.roamingEnemies?.find(
        (item) => item.coord.q === coord.q && item.coord.r === coord.r,
      );
      if (enemy) {
        void startRoamingFight(enemy.id);
        return;
      }
      const legal = current.legalMoves.some((item) => item.q === coord.q && item.r === coord.r);
      if (legal) {
        void move(coord.q, coord.r);
        return;
      }
      const cell = current.cells.find(
        (item) => item.coord.q === coord.q && item.coord.r === coord.r && item.eventId,
      );
      if (cell?.eventId) {
        setSelectedEvent({
          eventId: cell.eventId,
          kind: cell.eventKind ?? 'treasure',
          coord,
        });
      }
    });
    return () => {
      off();
      handle.destroy();
      rendererRef.current = null;
    };
  }, [combat, dungeon, move]);

  useEffect(() => {
    if (!dungeon && !combat && snapshot && rendererRef.current)
      rendererRef.current.render(snapshot);
  }, [combat, dungeon, snapshot]);

  useEffect(() => {
    if (!dungeon) {
      setDungeonInsets({ top: 0, bottom: 0 });
      return;
    }
    const update = () => {
      setDungeonInsets({
        top: headerRef.current?.offsetHeight ?? 0,
        bottom: dungeonPanelRef.current?.offsetHeight ?? 0,
      });
    };
    update();
    const observer = new ResizeObserver(update);
    if (headerRef.current) observer.observe(headerRef.current);
    if (dungeonPanelRef.current) observer.observe(dungeonPanelRef.current);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [dungeon]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__HEXREALMS__ = {
      getLocation: () => window.location.pathname,
      getWorld: () => snapshotRef.current,
      moveTo: (q, r) => {
        void move(q, r);
      },
      enterDungeon: (eventId) => {
        const current = snapshotRef.current;
        if (!current) return;
        void client
          .enterDungeon(current.worldId, {
            commandId: crypto.randomUUID(),
            expectedRevision: current.revision,
            eventId,
          })
          .then((result) => {
            apply(result.snapshot);
            setDungeon(result.dungeon);
          })
          .catch((cause: unknown) => setError(errorText(cause)));
      },
      openEvent: (eventId) => {
        const current = snapshotRef.current;
        if (!current) return;
        const cell = current.cells.find((item) => item.eventId === eventId);
        if (cell?.eventId) {
          setSelectedEvent({
            eventId: cell.eventId,
            kind: cell.eventKind ?? 'treasure',
            coord: cell.coord,
          });
        }
      },
    };
  }, [apply, client, move]);

  async function resolveSelected() {
    const current = snapshotRef.current;
    const event = selectedEvent;
    if (!current || !event || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await client.resolveEvent(current.worldId, event.eventId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
      });
      apply(result.snapshot);
      const nextInventory = await client.getInventory(result.snapshot.worldId).catch(() => null);
      if (nextInventory) setInventory(nextInventory);
      setSelectedEvent(null);
      setNotice(
        result.resolution.heal
          ? t('event.healed', { hp: result.resolution.heal })
          : t('event.reward', { gold: result.resolution.rewards.gold }),
      );
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function enterSelected() {
    const current = snapshotRef.current;
    const event = selectedEvent;
    if (!current || !event || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await client.enterDungeon(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        eventId: event.eventId,
      });
      apply(result.snapshot);
      setDungeon(result.dungeon);
      setSelectedEvent(null);
      setNotice(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function leaveDungeon() {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await client.exitDungeon(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
      });
      apply(result.snapshot);
      setDungeon(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function moveDungeonRoom(roomId: number) {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await client.moveInDungeon(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        roomId,
      });
      apply(result.snapshot);
      setDungeon(result.dungeon);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function lootDungeonRoom() {
    const current = snapshotRef.current;
    if (!current || !dungeon || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await client.lootDungeon(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        roomId: dungeon.currentRoomId,
      });
      apply(result.snapshot);
      setDungeon(result.dungeon);
      const nextInventory = await client.getInventory(current.worldId).catch(() => null);
      if (nextInventory) setInventory(nextInventory);
      setNotice(
        t('dungeon.lootReward', {
          gold: result.reward.gold,
          item: result.reward.items
            .map((item) => t(`item.${item.itemKey}` as MessageKey))
            .join(', '),
        }),
      );
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function startRoamingFight(enemyId: string) {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await client.startRoamingCombat(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        enemyId,
      });
      apply(result.snapshot);
      setCombat(result.combat);
      setSelectedEvent(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function startDungeonFight() {
    const current = snapshotRef.current;
    if (!current || !dungeon || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await client.startDungeonCombat(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        roomId: dungeon.currentRoomId,
      });
      apply(result.snapshot);
      setCombat(result.combat);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function startSelectedCombat() {
    const current = snapshotRef.current;
    const event = selectedEvent;
    if (!current || !event || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await client.startCombat(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        eventId: event.eventId,
      });
      apply(result.snapshot);
      setCombat(result.combat);
      setSelectedEvent(null);
      setError(null);
      setNotice(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function performCombatAction(action: CombatAction) {
    if (!combat || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    playSound(
      action.type === 'power_strike'
        ? 'power'
        : action.type === 'cleave'
          ? 'cleave'
          : action.type === 'defend'
            ? 'defend'
            : action.type === 'second_wind'
              ? 'heal'
              : 'attack',
    );
    try {
      const result = await client.combatAction(combat.combatId, {
        commandId: crypto.randomUUID(),
        expectedRevision: combat.revision,
        action,
      });
      setCombat(result.combat);
      apply(result.snapshot);
      const beforeHp = combat.combatants.find((item) => item.side === 'player')?.hp ?? 0;
      const afterHp = result.combat.combatants.find((item) => item.side === 'player')?.hp ?? 0;
      if (afterHp < beforeHp) playSound('hit');
      if (result.combat.status === 'victory') playSound('victory');
      if (result.combat.status === 'defeat') playSound('defeat');
      if (result.combat.status === 'retreat') playSound('click');
      if (result.reward) {
        setNotice(t('combat.reward', { xp: result.reward.xp, gold: result.reward.gold }));
        const nextInventory = await client.getInventory(result.snapshot.worldId).catch(() => null);
        if (nextInventory) setInventory(nextInventory);
      }
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function finishCombat() {
    playSound('click');
    setCombat(null);
    setError(null);
    setNotice(null);
    const current = snapshotRef.current;
    if (current && dungeon) {
      void client
        .getActiveDungeon(current.worldId)
        .then((active) => setDungeon(active.dungeon))
        .catch(() => undefined);
    }
  }

  async function equipFromInventory(itemKey: string) {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const next = await client.equipItem(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        itemKey,
      });
      apply(next);
      const nextInventory = await client.getInventory(current.worldId).catch(() => null);
      if (nextInventory) setInventory(nextInventory);
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function useFromInventory(itemKey: string) {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const next = await client.useItem(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        itemKey,
      });
      apply(next);
      const nextInventory = await client.getInventory(current.worldId).catch(() => null);
      if (nextInventory) setInventory(nextInventory);
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function openShop() {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    setShowShop(true);
    setError(null);
    try {
      setShop(await client.getShop(current.worldId));
    } catch (cause) {
      setShowShop(false);
      setError(errorText(cause));
    }
  }

  async function buyFromShop(itemKey: string) {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await client.buyItem(current.worldId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
        itemKey,
      });
      apply(result.snapshot);
      const nextInventory = await client.getInventory(current.worldId).catch(() => null);
      if (nextInventory) setInventory(nextInventory);
      setShop((previous) => (previous ? { ...previous, gold: result.gold } : previous));
      setNotice(t('shop.bought', { item: t(`item.${itemKey}` as MessageKey) }));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function openQuests() {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    setShowQuests(true);
    setError(null);
    try {
      const result = await client.getQuests(current.worldId);
      setQuests(result.quests);
    } catch (cause) {
      setShowQuests(false);
      setError(errorText(cause));
    }
  }

  async function claimQuest(questId: string) {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await client.claimQuest(current.worldId, questId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
      });
      apply(result.snapshot);
      const nextInventory = await client.getInventory(current.worldId).catch(() => null);
      if (nextInventory) setInventory(nextInventory);
      setQuests(
        (previous) =>
          previous?.map((quest) => (quest.id === questId ? result.quest : quest)) ?? null,
      );
      setNotice(t('quest.claimedNotice', { gold: result.reward.gold }));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function centerMap() {
    const current = snapshotRef.current;
    if (!current) return;
    rendererRef.current?.centerOn(current.position);
  }

  async function openNpc() {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    setShowNpc(true);
    setError(null);
    try {
      const result = await client.getQuests(current.worldId);
      setQuests(result.quests);
    } catch (cause) {
      setShowNpc(false);
      setError(errorText(cause));
    }
  }

  async function acceptElderQuest(questId: string) {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await client.acceptQuest(current.worldId, questId, {
        commandId: crypto.randomUUID(),
        expectedRevision: current.revision,
      });
      apply(result.snapshot);
      setQuests(
        (previous) =>
          previous?.map((quest) => (quest.id === questId ? result.quest : quest)) ?? null,
      );
      setNotice(t('npc.accepted'));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function onDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      setSelectedEvent(null);
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button, [href], input');
    if (!focusable || focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  const dungeonRoom = dungeon
    ? dungeon.rooms.find((room) => room.id === dungeon.currentRoomId)
    : undefined;
  const ownedItems = new Set(inventory?.items.map((item) => item.itemKey) ?? []);
  const visibleEvents = (snapshot?.cells ?? []).filter(
    (cell) => cell.state === 'visible' && cell.eventId,
  );
  const markerColor = (kind: string | undefined) =>
    kind === 'battle' || kind === 'ambush'
      ? '#ff5c5c'
      : kind === 'chest'
        ? '#e0c97a'
        : kind === 'dungeon_entrance'
          ? '#9c7bd8'
          : kind === 'shrine'
            ? '#7bd6ff'
            : '#d8b45a';

  if (combat) {
    return (
      <CombatView
        combat={combat}
        busy={busy}
        error={error}
        onAttack={(targetId) => void performCombatAction({ type: 'attack', targetId })}
        onPowerStrike={(targetId) => void performCombatAction({ type: 'power_strike', targetId })}
        onCleave={() => void performCombatAction({ type: 'cleave' })}
        onSecondWind={() => void performCombatAction({ type: 'second_wind' })}
        onDefend={() => void performCombatAction({ type: 'defend' })}
        onRetreat={() => void performCombatAction({ type: 'retreat' })}
        onFinish={finishCombat}
      />
    );
  }

  return (
    <main className="fixed inset-0 overflow-hidden bg-[var(--hr-bg)]">
      {dungeon ? (
        <DungeonView
          dungeon={dungeon}
          insetTop={dungeonInsets.top}
          insetBottom={dungeonInsets.bottom}
        />
      ) : (
        <div ref={containerRef} className="absolute inset-0" aria-label="World map" />
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col items-start">
        <header
          ref={headerRef}
          className="pointer-events-none flex w-full flex-wrap items-center gap-x-3 gap-y-1 bg-black/45 px-4 py-3 backdrop-blur"
        >
          <Link
            to="/worlds"
            className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm"
          >
            ← {t('common.back')}
          </Link>
          {dungeon ? (
            <>
              <span className="text-sm">
                {t('dungeon.room', {
                  current: dungeon.currentRoomId + 1,
                  total: dungeon.rooms.length,
                })}
              </span>
              <button
                type="button"
                onClick={() => void leaveDungeon()}
                disabled={busy || (dungeon.currentRoomId !== 0 && !dungeon.completed)}
                className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm disabled:opacity-50"
              >
                {t('dungeon.exit')}
              </button>
            </>
          ) : (
            <>
              <span className="text-sm">
                {snapshot
                  ? t('world.position', { q: snapshot.position.q, r: snapshot.position.r })
                  : t('common.loading')}
              </span>
              {snapshot ? (
                <>
                  <span className="text-xs text-[var(--hr-muted)]">
                    {t('world.revision', { revision: snapshot.revision })}
                  </span>
                  <span className="text-xs text-[var(--hr-muted)]">
                    {t('world.moves', { count: snapshot.legalMoves.length })}
                  </span>
                </>
              ) : null}
            </>
          )}
          {snapshot ? (
            <span className="text-xs text-[var(--hr-muted)]">
              {t('inventory.gold', { gold: snapshot.character.gold })}
            </span>
          ) : null}
          <button
            type="button"
            onClick={centerMap}
            className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm"
          >
            {t('world.center')}
          </button>
          <AudioToggle />
          <button
            type="button"
            onClick={() => setShowInventory((value) => !value)}
            className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm"
          >
            {t('inventory.toggle')}
          </button>
          <button
            type="button"
            onClick={() => setShowCharacter((value) => !value)}
            className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm"
          >
            {t('character.toggle')}
          </button>
          <button
            type="button"
            onClick={() => void openShop()}
            className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm"
          >
            {t('shop.toggle')}
          </button>
          <button
            type="button"
            onClick={() => void openQuests()}
            className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm"
          >
            {t('quest.toggle')}
          </button>
          <button
            type="button"
            onClick={() => void openNpc()}
            className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm"
          >
            {t('npc.toggle')}
          </button>
        </header>

        {!dungeon && !combat ? (
          <aside
            aria-label={t('world.eventsNearby')}
            className="pointer-events-auto m-4 w-[min(18rem,calc(100%-2rem))] rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)]/95 p-3"
          >
            <button
              type="button"
              aria-expanded={showEvents}
              aria-controls="nearby-events"
              onClick={() => setShowEvents((value) => !value)}
              className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold"
            >
              <span>
                {t('world.eventsNearby')} ({visibleEvents.length})
              </span>
              <span aria-hidden="true">{showEvents ? '▾' : '▸'}</span>
            </button>
            {showEvents ? (
              <div id="nearby-events" className="mt-2 space-y-2">
                {visibleEvents.length === 0 ? (
                  <p className="text-xs text-[var(--hr-muted)]">{t('world.noEventsNearby')}</p>
                ) : (
                  <ul className="max-h-[38dvh] space-y-1 overflow-y-auto">
                    {visibleEvents.map((cell) => (
                      <li key={cell.eventId}>
                        <button
                          type="button"
                          onClick={() => {
                            if (!cell.eventId) return;
                            setSelectedEvent({
                              eventId: cell.eventId,
                              kind: cell.eventKind ?? 'treasure',
                              coord: cell.coord,
                            });
                          }}
                          className="flex w-full items-center gap-2 rounded-lg border border-[var(--hr-border)] px-2 py-1.5 text-left text-xs hover:bg-[var(--hr-border)]/40"
                        >
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: markerColor(cell.eventKind) }}
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {t(`event.${cell.eventKind ?? 'treasure'}` as MessageKey)}
                          </span>
                          <span className="text-[var(--hr-muted)]">
                            {cell.coord.q},{cell.coord.r}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="border-t border-[var(--hr-border)] pt-2 text-[11px] text-[var(--hr-muted)]">
                  {t('world.enemyHint')}
                </p>
                {snapshot?.roamingEnemies && snapshot.roamingEnemies.length > 0 ? (
                  <div className="border-t border-[var(--hr-border)] pt-2">
                    <p className="text-xs font-semibold">{t('world.enemiesNearby')}</p>
                    <ul className="mt-1 space-y-1">
                      {snapshot.roamingEnemies.map((enemy) => (
                        <li key={enemy.id}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void startRoamingFight(enemy.id)}
                            className="flex w-full items-center gap-2 rounded-lg border border-[var(--hr-border)] px-2 py-1.5 text-left text-xs hover:bg-[var(--hr-border)]/40 disabled:opacity-50"
                          >
                            <span className="min-w-0 flex-1 truncate">
                              {t(`enemy.${enemy.kind}` as MessageKey)}
                            </span>
                            <span className="text-[var(--hr-muted)]">
                              {enemy.coord.q},{enemy.coord.r}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <p className="text-[11px] text-[var(--hr-muted)]">{t('world.cameraHint')}</p>
              </div>
            ) : null}
          </aside>
        ) : null}

        {dungeon && dungeonRoom ? (
          <aside
            ref={dungeonPanelRef}
            aria-label={t('dungeon.actions')}
            className="pointer-events-auto fixed bottom-4 left-4 right-4 z-30 max-h-[45dvh] space-y-3 overflow-y-auto rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-4 sm:right-auto sm:w-80"
          >
            <p className="text-sm text-[var(--hr-muted)]">
              {t('dungeon.roomKind', {
                kind: t(`dungeon.kind.${dungeonRoom.kind}` as MessageKey),
              })}
            </p>
            {dungeon.completed ? (
              <p className="text-sm font-semibold text-[var(--hr-accent)]">
                {t('dungeon.completed')}
              </p>
            ) : null}
            <p className="text-sm">{t('dungeon.monsters', { count: dungeonRoom.monsters })}</p>
            {dungeonRoom.cleared ? (
              <p className="text-sm text-[var(--hr-accent)]">{t('dungeon.cleared')}</p>
            ) : null}
            {dungeonRoom.chestLooted ? (
              <p className="text-sm text-[var(--hr-accent)]">{t('dungeon.looted')}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {dungeonRoom.connections.map((roomId) => (
                <button
                  key={roomId}
                  type="button"
                  disabled={busy}
                  onClick={() => void moveDungeonRoom(roomId)}
                  className="rounded-lg border border-[var(--hr-border)] px-3 py-2 text-sm disabled:opacity-50"
                >
                  {t('dungeon.goTo', { room: roomId + 1 })}
                </button>
              ))}
            </div>
            {dungeonRoom.kind === 'chest' && !dungeonRoom.chestLooted ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void lootDungeonRoom()}
                className="w-full rounded-lg bg-[var(--hr-accent)] px-3 py-2 text-sm font-semibold text-[#07101f] disabled:opacity-50"
              >
                {t('dungeon.loot')}
              </button>
            ) : null}
            {dungeonRoom.monsters > 0 && !dungeonRoom.cleared ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void startDungeonFight()}
                className="w-full rounded-lg bg-[var(--hr-accent)] px-3 py-2 text-sm font-semibold text-[#07101f] disabled:opacity-50"
              >
                {t('dungeon.fight')}
              </button>
            ) : null}
            <p className="border-t border-[var(--hr-border)] pt-2 text-[11px] text-[var(--hr-muted)]">
              {t('dungeon.legend')}
            </p>
          </aside>
        ) : null}
      </div>

      {showShop && shop ? (
        <ShopPanel
          catalog={shop}
          owned={ownedItems}
          busy={busy}
          onBuy={(itemKey) => void buyFromShop(itemKey)}
          onClose={() => setShowShop(false)}
        />
      ) : null}

      {showQuests && quests ? (
        <QuestPanel
          quests={quests}
          busy={busy}
          onClaim={(questId) => void claimQuest(questId)}
          onClose={() => setShowQuests(false)}
        />
      ) : null}

      {showNpc && quests ? (
        <NpcPanel
          quests={quests}
          busy={busy}
          onAccept={(questId) => void acceptElderQuest(questId)}
          onClose={() => setShowNpc(false)}
        />
      ) : null}

      {showInventory ? (
        <aside
          role="dialog"
          aria-label={t('inventory.title')}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setShowInventory(false);
          }}
          className="absolute right-4 top-44 z-20 max-h-[calc(100dvh-12rem)] w-64 space-y-3 overflow-y-auto rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-4 sm:top-20"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">{t('inventory.title')}</h2>
            <button
              type="button"
              onClick={() => setShowInventory(false)}
              className="rounded border border-[var(--hr-border)] px-2 py-1 text-xs"
            >
              {t('inventory.close')}
            </button>
          </div>
          <p className="text-sm text-[var(--hr-muted)]">
            {t('inventory.gold', {
              gold: inventory?.gold ?? snapshot?.character.gold ?? 0,
            })}
          </p>
          {inventory && inventory.items.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {inventory.items.map((item) => (
                <li key={item.itemKey} className="flex items-center justify-between gap-2">
                  <span className="truncate">{t(`item.${item.itemKey}` as MessageKey)}</span>
                  <span className="shrink-0 text-xs text-[var(--hr-muted)]">×{item.quantity}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--hr-muted)]">{t('inventory.empty')}</p>
          )}
        </aside>
      ) : null}

      {showCharacter && snapshot ? (
        <CharacterPanel
          character={snapshot.character}
          inventory={inventory}
          busy={busy}
          onEquip={(itemKey) => void equipFromInventory(itemKey)}
          onUse={(itemKey) => void useFromInventory(itemKey)}
          onClose={() => setShowCharacter(false)}
        />
      ) : null}

      {snapshot && !dungeon ? (
        <nav
          aria-label={t('world.legalMoves')}
          className="absolute bottom-12 right-4 z-10 flex max-w-[12rem] flex-wrap justify-end gap-1"
        >
          {snapshot.legalMoves.map((target) => (
            <button
              key={`${target.q},${target.r}`}
              type="button"
              onClick={() => void move(target.q, target.r)}
              aria-label={t('world.moveTo', { q: target.q, r: target.r })}
              className="rounded border border-[var(--hr-border)] bg-black/40 px-2 py-1 text-xs"
            >
              {target.q},{target.r}
            </button>
          ))}
        </nav>
      ) : null}

      {notice ? (
        <p
          role="status"
          className="absolute inset-x-4 bottom-14 z-10 rounded-lg bg-[var(--hr-surface)] px-3 py-2 text-center text-sm"
        >
          {notice}
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="absolute inset-x-4 bottom-14 z-10 rounded-lg bg-[var(--hr-surface)] px-3 py-2 text-center text-sm text-[var(--hr-danger)]"
        >
          {error}
        </p>
      ) : null}

      {selectedEvent ? (
        <div
          className="absolute inset-0 z-20 flex items-end justify-center bg-black/60 p-4 sm:items-center"
          onClick={() => setSelectedEvent(null)}
          role="presentation"
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('event.title')}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-5"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={onDialogKeyDown}
          >
            <h2 className="text-lg font-semibold">
              {t(`event.${selectedEvent.kind}` as MessageKey)}
            </h2>
            <p className="text-sm text-[var(--hr-muted)]">
              {selectedEvent.kind === 'battle' || selectedEvent.kind === 'ambush'
                ? t('combat.fightPrompt')
                : null}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="rounded-lg border border-[var(--hr-border)] px-3 py-2 text-sm"
              >
                {t('event.close')}
              </button>
              {selectedEvent.kind === 'treasure' ||
              selectedEvent.kind === 'chest' ||
              selectedEvent.kind === 'shrine' ? (
                <button
                  type="button"
                  autoFocus
                  disabled={busy}
                  onClick={() => void resolveSelected()}
                  className="rounded-lg bg-[var(--hr-accent)] px-3 py-2 text-sm font-semibold text-[#07101f] disabled:opacity-60"
                >
                  {selectedEvent.kind === 'shrine' ? t('event.pray') : t('event.resolve')}
                </button>
              ) : null}
              {selectedEvent.kind === 'dungeon_entrance' ? (
                <button
                  type="button"
                  autoFocus
                  disabled={busy}
                  onClick={() => void enterSelected()}
                  className="rounded-lg bg-[var(--hr-accent)] px-3 py-2 text-sm font-semibold text-[#07101f] disabled:opacity-60"
                >
                  {t('event.enter')}
                </button>
              ) : null}
              {selectedEvent.kind === 'battle' || selectedEvent.kind === 'ambush' ? (
                <button
                  type="button"
                  autoFocus
                  disabled={busy}
                  onClick={() => void startSelectedCombat()}
                  className="rounded-lg bg-[var(--hr-accent)] px-3 py-2 text-sm font-semibold text-[#07101f] disabled:opacity-60"
                >
                  {t('combat.fight')}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {!dungeon ? (
        <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/60 to-transparent px-4 py-3 text-center text-xs text-[var(--hr-muted)]">
          {t('world.legend')}
        </footer>
      ) : null}
    </main>
  );
}
