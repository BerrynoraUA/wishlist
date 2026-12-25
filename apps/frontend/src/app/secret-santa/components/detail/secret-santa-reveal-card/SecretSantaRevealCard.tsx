"use client";

import { useGT } from "gt-next";
import type { SecretSantaPerson } from "@wishlist/backend/types/secret-santa";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/Button/Button";
import { SecretSantaDrawRing } from "../secret-santa-draw-ring/SecretSantaDrawRing";
import styles from "./SecretSantaRevealCard.module.scss";

type Props = {
  participants: SecretSantaPerson[];
  revealing: boolean;
  onReveal: () => void;
};

/** Covers the match until this person has watched the draw. */
export function SecretSantaRevealCard({ participants, revealing, onReveal }: Props) {
  const t = useGT();

  return (
    <section className={styles.card}>
      <SecretSantaDrawRing people={participants} size={72} maxRadius={130} paused={revealing} />
      <h2>{t("Names are drawn!", { $id: "secretSanta.reveal.title" })}</h2>
      <p>{t("Ready to find out who you're gifting?", { $id: "secretSanta.reveal.prompt" })}</p>
      <Button onClick={onReveal}>
        <Gift size={16} />
        <span>{t("Reveal my match", { $id: "secretSanta.reveal.button" })}</span>
      </Button>
    </section>
  );
}
