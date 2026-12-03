import {
  useUserGuideActiveTarget,
  useUserGuideTargetRegistration,
} from "@/components/user-guide/user-guide-provider";
import { GuideHint } from "@/components/user-guide/guide-hint";
import { GuidePulseBorder } from "@/components/user-guide/guide-pulse-border";
import { physicalLeft } from "@/lib/rtl";
import * as React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

export function GuideTarget({
  attachedTooltip = true,
  children,
  borderRadius = 12,
  forceActive = false,
  id,
  onGuideActivate,
  portalHighlight = false,
  portalTooltipAnchor = "target",
  style,
  tooltipHorizontalOffset,
  tooltipPlacementOverride,
  tooltipVerticalOffset,
  windowXCorrection,
}: {
  attachedTooltip?: boolean;
  children: React.ReactNode;
  borderRadius?: number;
  forceActive?: boolean;
  id: string;
  onGuideActivate?: () => void;
  portalHighlight?: boolean;
  portalTooltipAnchor?: "target" | "footer";
  style?: StyleProp<ViewStyle>;
  tooltipHorizontalOffset?: number;
  tooltipPlacementOverride?: "top" | "bottom";
  tooltipVerticalOffset?: number;
  /** Added to the measured x, for parents whose native measurement is known to be off. */
  windowXCorrection?: () => number;
}) {
  const ref = React.useRef<View>(null);
  const { activeTargetId, registerTarget, requestLayoutMeasure } = useUserGuideTargetRegistration();
  const active = forceActive || activeTargetId === id;
  const footerHighlight = active && portalTooltipAnchor === "footer";

  React.useLayoutEffect(() => {
    return registerTarget(id, {
      activate: onGuideActivate,
      attachedTooltip,
      portalHighlight,
      footer: portalTooltipAnchor === "footer",
      ref,
      horizontalOffset: tooltipHorizontalOffset,
      preferredSide: tooltipPlacementOverride,
      verticalOffset: tooltipVerticalOffset,
      windowXCorrection,
    });
  }, [
    attachedTooltip,
    id,
    onGuideActivate,
    portalHighlight,
    portalTooltipAnchor,
    registerTarget,
    tooltipHorizontalOffset,
    tooltipPlacementOverride,
    tooltipVerticalOffset,
    windowXCorrection,
  ]);

  return (
    <View
      ref={ref}
      collapsable={false}
      className="relative"
      onLayout={active ? requestLayoutMeasure : undefined}
      pointerEvents="box-none"
      style={[style, footerHighlight ? { margin: -5, padding: 5 } : null]}
    >
      {children}
      {active ? (
        <ActiveTarget
          ref={ref}
          forceActive={forceActive}
          portalHighlight={portalHighlight}
          borderRadius={borderRadius + (footerHighlight ? 5 : 0)}
          outset={footerHighlight ? 0 : 5}
        />
      ) : null}
    </View>
  );
}

function ActiveTarget({
  ref,
  forceActive,
  portalHighlight,
  borderRadius,
  outset,
}: {
  ref: React.RefObject<View | null>;
  forceActive: boolean;
  portalHighlight: boolean;
  borderRadius: number;
  outset: number;
}) {
  const active = useUserGuideActiveTarget();
  const target = active?.ref === ref ? active : null;
  const placement = target?.placement;
  return (
    <>
      {!portalHighlight && (forceActive || target) ? (
        <GuidePulseBorder borderRadius={borderRadius} outset={outset} />
      ) : null}
      {target && placement ? (
        <GuideHint
          key={target.key}
          hint={target.hint}
          style={{
            ...physicalLeft(target.left),
            ...(placement.side === "top"
              ? { bottom: "100%", marginBottom: placement.gap }
              : { top: "100%", marginTop: placement.gap }),
            width: placement.width,
            maxHeight: placement.maxHeight,
            zIndex: 80,
          }}
          side={placement.side}
          arrowLeft={placement.arrowLeft}
          onLayout={target.onHintLayout}
        />
      ) : null}
    </>
  );
}
