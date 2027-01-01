import { Icon } from "@/components/ui/icon";
import { TextClassContext } from "@/components/ui/text";
import { motionDuration } from "@/lib/motion";
import { cn } from "@/lib/utils";
import * as AccordionPrimitive from "@rn-primitives/accordion";
import { ChevronDown } from "lucide-react-native";
import * as React from "react";
import { Pressable } from "react-native";
import Animated, {
  FadeIn,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

const CONTENT_ENTERING = FadeIn.duration(motionDuration.fast);

function Accordion({
  children,
  ref: _ref,
  ...props
}: Omit<React.ComponentProps<typeof AccordionPrimitive.Root>, "asChild">) {
  return (
    <LayoutAnimationConfig skipEntering>
      <AccordionPrimitive.Root {...(props as AccordionPrimitive.RootProps)}>
        {children}
      </AccordionPrimitive.Root>
    </LayoutAnimationConfig>
  );
}

function AccordionItem({
  children,
  className,
  value,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      className={cn("border-border border-b overflow-hidden", className)}
      value={value}
      {...props}
    >
      {children}
    </AccordionPrimitive.Item>
  );
}

function AccordionTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Trigger> & {
  children?: React.ReactNode;
}) {
  const { isExpanded } = AccordionPrimitive.useItemContext();
  const progress = useSharedValue(isExpanded ? 1 : 0);
  const isFirstRender = React.useRef(true);

  React.useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    progress.set(
      withTiming(isExpanded ? 1 : 0, {
        duration: isExpanded ? motionDuration.normal : motionDuration.fast,
      }),
    );
  }, [isExpanded, progress]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.get() * 180}deg` }],
  }));

  return (
    <TextClassContext.Provider value="text-left text-sm font-medium">
      <AccordionPrimitive.Header>
        <AccordionPrimitive.Trigger {...props} asChild>
          <Pressable
            className={cn(
              "flex-row items-start justify-between gap-4 rounded-md py-4 disabled:opacity-50",
              className,
            )}
          >
            <>{children}</>
            <Animated.View style={chevronStyle}>
              <Icon as={ChevronDown} size={16} className="text-muted-foreground shrink-0" />
            </Animated.View>
          </Pressable>
        </AccordionPrimitive.Trigger>
      </AccordionPrimitive.Header>
    </TextClassContext.Provider>
  );
}

function AccordionContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <TextClassContext.Provider value="text-sm">
      <AccordionPrimitive.Content className="overflow-hidden" {...props}>
        <Animated.View entering={CONTENT_ENTERING} className={cn("pb-4", className)}>
          {children}
        </Animated.View>
      </AccordionPrimitive.Content>
    </TextClassContext.Provider>
  );
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
