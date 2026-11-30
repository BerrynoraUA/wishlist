import { Link, type Href } from "expo-router";
import * as React from "react";
import { View } from "react-native";

/**
 * Opens `href` with the iOS 18+ zoom transition: the tapped element grows into the next
 * screen, and swiping back (or going back) shrinks the screen into it again. Elsewhere it
 * is a plain `Link`. `children` must be one pressable element; its own `onPress` still runs.
 * The destination needs the default stack animation (`detailScreenAnimation`).
 *
 * On iOS the zoom source drops its child's accessibility label, leaving VoiceOver and Voice
 * Control an unnamed button. Pass the label here as well and it is set on a wrapper instead.
 */
export function ZoomLink({
  href,
  accessibilityLabel,
  children,
}: {
  href: Href;
  accessibilityLabel?: string;
  children: React.ReactElement;
}) {
  const link = (
    <Link href={href} asChild>
      <Link.AppleZoom>{children}</Link.AppleZoom>
    </Link>
  );

  if (process.env.EXPO_OS !== "ios" || !accessibilityLabel) return link;

  return (
    <View
      accessible
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      collapsable={false}
    >
      {link}
    </View>
  );
}
