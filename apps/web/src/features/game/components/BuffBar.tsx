import type { GameBuffs } from '@dungeon-fog/shared';

interface Props {
  buffs: GameBuffs;
}

export function BuffBar({ buffs }: Props) {
  const chips: string[] = [];
  if (buffs.nextFleeFree) chips.push('💨 Fuite sûre');
  if (buffs.nextFightHalf) chips.push('🗡️ Combat ÷2');
  if (buffs.nextTreasureDouble) chips.push('📜 Trésor ×2');
  if (buffs.nextTrapAmp) chips.push('📜 Piège +');
  if (buffs.nextRoomBias === 'TREASURE') chips.push('✨ → Trésor');
  if (buffs.nextRoomBias === 'HEAL') chips.push('✨ → Soin');
  if (buffs.rerollNextRoom) chips.push('🎲 Relance');

  return (
    <div className="buff-bar" aria-label="Effets boutique">
      {chips.length ? (
        chips.map((c) => (
          <span key={c} className="buff-chip">
            {c}
          </span>
        ))
      ) : (
        <span className="buff-empty">Aucun effet boutique actif</span>
      )}
    </div>
  );
}
