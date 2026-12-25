"use client";

import { type CSSProperties, useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useGT } from "gt-next";
import type { SecretSantaPerson } from "@wishlist/backend/types/secret-santa";
import { Button } from "@/components/ui/Button/Button";
import { SecretSantaDrawRing } from "../secret-santa-draw-ring/SecretSantaDrawRing";
import { SecretSantaPersonAvatar } from "../secret-santa-person-avatar/SecretSantaPersonAvatar";
import { playConfetti } from "./confetti";
import styles from "./SecretSantaRevealOverlay.module.scss";

/** Timeline in ms; the stylesheet delays everything after the spin by `--pop`. */
const SPIN_MS = 3080;
const POP_AT = SPIN_MS + 60;
const BUTTON_AFTER_POP = 1210;

type Props = {
  participants: SecretSantaPerson[];
  receiver: SecretSantaPerson;
  /** The match is on screen from here on. */
  onReveal: () => void;
  onClose: () => void;
};

/**
 * Full-screen draw: everyone's coin whirls around a ring that brakes on the viewer's match,
 * whose coin lifts out, turns edge-on and opens into the match card.
 */
export function SecretSantaRevealOverlay({ participants, receiver, onReveal, onClose }: Props) {
  const t = useGT();
  const dialogRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [interactive, setInteractive] = useState(false);
  const [closing, setClosing] = useState(false);
  const popAt = reducedMotion ? 0 : POP_AT;

  const reveal = useEffectEvent(() => {
    onReveal();
    const canvas = canvasRef.current;
    const stage = stageRef.current?.getBoundingClientRect();
    if (reducedMotion || !canvas || !stage) return undefined;
    return playConfetti(canvas, stage.top + stage.height / 2);
  });

  useEffect(() => {
    let stopConfetti: (() => void) | undefined;
    const timers = [
      setTimeout(() => {
        stopConfetti = reveal();
      }, popAt),
      setTimeout(() => setInteractive(true), popAt + BUTTON_AFTER_POP),
    ];
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    return () => {
      timers.forEach(clearTimeout);
      stopConfetti?.();
      document.body.style.overflow = previousOverflow;
    };
  }, [popAt]);

  const name =
    receiver.display_name ??
    receiver.nickname ??
    t("Assigned person", { $id: "secretSanta.receiverCard.assignedFallback" });

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      data-ui-modal
      aria-label={t("Names are drawn!", { $id: "secretSanta.reveal.title" })}
      tabIndex={-1}
      className={`${styles.overlay} ${closing ? styles.closing : ""}`}
      style={{ "--spin": `${SPIN_MS}ms`, "--pop": `${popAt}ms` } as CSSProperties}
      onKeyDown={(event) => {
        // The button is the only control, so focus has nowhere else to go.
        if (event.key === "Tab") event.preventDefault();
        if (event.key === "Escape" && interactive) setClosing(true);
      }}
      onAnimationEnd={(event) => {
        if (closing && event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.backdrop} />
      <div className={styles.content}>
        <div ref={stageRef} className={styles.stage}>
          <div className={styles.rays} />
          <div className={styles.ring}>
            <SecretSantaDrawRing
              people={participants}
              receiver={receiver}
              size={108}
              maxRadius={Math.min(window.innerWidth * 0.34, 230)}
            />
          </div>
          <div className={styles.flash} />
          <div className={styles.card}>
            <span className={styles.eyebrow}>
              {t("Your Secret Santa match", { $id: "secretSanta.receiverCard.matchHint" })}
            </span>
            <SecretSantaPersonAvatar person={receiver} size="lg" />
            <strong>{name}</strong>
            {receiver.nickname ? <span>@{receiver.nickname}</span> : null}
          </div>
        </div>
        <h2 className={styles.title}>
          {t("Names are drawn!", { $id: "secretSanta.reveal.title" })}
        </h2>
        <p className={styles.subtitle}>
          {t("Time to find the perfect gift.", { $id: "secretSanta.reveal.subtitle" })}
        </p>
        <div className={styles.action}>
          {interactive ? (
            <Button autoFocus fullWidth onClick={() => setClosing(true)}>
              {t("Let's go!", { $id: "secretSanta.reveal.close" })}
            </Button>
          ) : null}
        </div>
      </div>
      <canvas ref={canvasRef} className={styles.confetti} aria-hidden />
    </div>,
    document.body,
  );
}
