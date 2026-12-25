import type { CSSProperties } from "react";
import type { SecretSantaPerson } from "@wishlist/backend/types/secret-santa";
import styles from "./SecretSantaDrawRing.module.scss";

const MAX_COINS = 16;
const RIMS = ["#db2777", "#7c5cff", "#0d9488", "#f59e0b", "#3b82f6", "#e11d48"];

/** Discs stacked between the two faces, close enough to read as a solid edge. */
const RIM_DEPTHS = [-0.3, -0.15, 0, 0.15, 0.3];

type Props = {
  people: SecretSantaPerson[];
  size: number;
  maxRadius: number;
  /** Stops the idle ring, for when something covers it. */
  paused?: boolean;
  /** Spins once, brakes on this person, then lifts their coin and scatters the rest. */
  receiver?: SecretSantaPerson;
};

function Face({ person }: { person: SecretSantaPerson }) {
  if (person.avatar_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={person.avatar_url} alt="" draggable={false} />;
  }
  return <span>{(person.display_name ?? person.nickname ?? "?").charAt(0).toUpperCase()}</span>;
}

/**
 * Everyone in the draw as thick avatar coins circling on a tilted orbit. The motion is only CSS
 * transforms, so the compositor plays it at the display's own refresh rate.
 */
export function SecretSantaDrawRing({ people, size, maxRadius, paused = false, receiver }: Props) {
  const others = people.filter((person) => person.id !== receiver?.id);
  const coins = (receiver ? [receiver, ...others] : others).slice(0, MAX_COINS);
  // Fewer people make a tighter ring, so the coins stay neighbours instead of drifting apart.
  const radius = Math.min(
    Math.max((coins.length * size * 1.2) / (Math.PI * 2), size * 0.8),
    maxRadius,
  );

  return (
    <div
      aria-hidden
      className={`${styles.stage} ${receiver ? styles.drawing : styles.idle}`}
      data-paused={paused || undefined}
      style={
        {
          "--size": `${size}px`,
          "--radius": `${radius}px`,
          // Overshoots the match by a hair, like a prize wheel settling on its peg.
          "--overshoot": `${Math.min((360 / coins.length) * 0.22, 5)}deg`,
        } as CSSProperties
      }
    >
      <div className={styles.orbit}>
        {coins.map((person, index) => (
          <div
            key={person.id}
            className={styles.seat}
            style={
              {
                "--angle": `${(index / coins.length) * 360}deg`,
                "--rim": RIMS[index % RIMS.length],
              } as CSSProperties
            }
          >
            <div className={receiver && index === 0 ? styles.winner : styles.coin}>
              <div className={styles.turn}>
                {RIM_DEPTHS.map((depth) => (
                  <i
                    key={depth}
                    className={styles.rim}
                    style={{ "--depth": depth } as CSSProperties}
                  />
                ))}
                <div className={styles.face}>
                  <Face person={person} />
                </div>
                <div className={`${styles.face} ${styles.back}`}>
                  <Face person={person} />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
