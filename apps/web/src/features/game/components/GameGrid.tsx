import type { PublicGameState } from '@dungeon-fog/shared';

interface Props {
  state: PublicGameState;
  onCell: (x: number, y: number) => void;
  disabled?: boolean;
}

export function GameGrid({ state, onCell, disabled }: Props) {
  const cells = [...state.cells].sort((a, b) => a.y - b.y || a.x - b.x);

  return (
    <div id="grid" role="grid" aria-label="Grille 5 sur 5">
      {cells.map((c) => {
        const isPlayer = c.x === state.playerX && c.y === state.playerY;
        const adjacent =
          Math.abs(c.x - state.playerX) + Math.abs(c.y - state.playerY) === 1;
        const classes = [
          'cell',
          c.revealed ? 'revealed' : 'fog',
          isPlayer ? 'player' : '',
          adjacent && !disabled ? 'reachable' : '',
          c.type === 'EXIT' ? 'exit' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <button
            key={`${c.x}-${c.y}`}
            type="button"
            className={classes}
            data-x={c.x}
            data-y={c.y}
            disabled={disabled || (!adjacent && !isPlayer)}
            onClick={() => onCell(c.x, c.y)}
          >
            <span className="cell-emoji">
              {isPlayer ? '🧙‍♂️' : c.revealed ? c.emoji || '·' : ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}
