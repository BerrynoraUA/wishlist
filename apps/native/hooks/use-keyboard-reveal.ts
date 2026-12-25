import type { useSettingsHero } from "@/components/settings/settings-hero";
import { getKeyboardRevealOffset } from "@/lib/keyboard-reveal";
import * as React from "react";
import { Keyboard, TextInput, type View } from "react-native";
import type Animated from "react-native-reanimated";

/**
 * Scrolls a settings section and its focused field above the Android keyboard, which draws
 * over the edge-to-edge window instead of shrinking it. iOS does this itself through
 * `automaticallyAdjustKeyboardInsets`.
 *
 * The scroll view keeps its size on purpose. Resizing it makes Android run its own scroll
 * to the focused field, which races this one and can leave the header half docked.
 */
export function useKeyboardReveal({ layout, scrollY }: ReturnType<typeof useSettingsHero>) {
  const { dockDistance, dockedHeight } = layout;
  const scrollRef = React.useRef<Animated.ScrollView>(null);
  const contentRef = React.useRef<View>(null);
  const sectionRef = React.useRef<View>(null);
  const focused = React.useRef(false);

  const reveal = React.useCallback(() => {
    const content = contentRef.current;
    const keyboard = Keyboard.metrics();
    if (process.env.EXPO_OS !== "android" || !focused.current || !content || !keyboard) return;

    sectionRef.current?.measureLayout(content, (_x, sectionTop, _width, sectionHeight) => {
      TextInput.State.currentlyFocusedInput()?.measureLayout(content, (_fieldX, fieldTop) => {
        const y = getKeyboardRevealOffset({
          scrollY: scrollY.get(),
          keyboardTop: keyboard.screenY,
          sectionBottom: sectionTop + sectionHeight,
          fieldTop,
          dockedHeight,
          dockDistance,
        });
        scrollRef.current?.scrollTo({ y, animated: true });
      });
    });
  }, [dockDistance, dockedHeight, scrollY]);

  React.useEffect(() => {
    // Also fires when an open keyboard changes height.
    const subscription = Keyboard.addListener("keyboardDidShow", reveal);
    return () => subscription.remove();
  }, [reveal]);

  return {
    scrollRef,
    contentRef,
    sectionProps: {
      ref: sectionRef,
      collapsable: false,
      onFocus: () => {
        focused.current = true;
        reveal();
      },
      onBlur: () => {
        focused.current = false;
      },
    },
  };
}
