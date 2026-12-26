import * as Haptics from "expo-haptics";
import React from "react";
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { IconSymbol, type IconSymbolName } from "@/components/ui/IconSymbol";
import { resolveCategoryIcon } from "@/constants/CategoryIcons";
import type { AppTheme } from "@/constants/Themes";

export function triggerSelectionHaptic() {
  if (Platform.OS === "ios") {
    void Haptics.selectionAsync().catch(() => {});
  }
}

export function getCardShadow(colors: AppTheme): ViewStyle {
  if (colors.mode === "dark") return {};
  return Platform.select<ViewStyle>({
    ios: {
      shadowColor: "#2B1E1A",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
    },
    web: {
      boxShadow: "0 2px 10px rgba(43, 30, 26, 0.045)",
    } as ViewStyle,
    default: {
      elevation: 1,
    },
  });
}

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  activeColor?: string;
  onActiveColor?: string;
};

export function IosSegmentedControl<T extends string>({
  colors,
  options,
  value,
  onChange,
  style,
}: {
  colors: AppTheme;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const isDark = colors.mode === "dark";
  const trackBg = isDark ? colors.card : colors.surfaceSecondary;
  const raisedThumbBg = isDark ? colors.border : colors.card;

  return (
    <View
      style={[
        styles.segmentTrack,
        {
          backgroundColor: trackBg,
          borderColor: isDark ? colors.border : "transparent",
          borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
        },
        style,
      ]}
      accessibilityRole="tablist"
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        const fillColor = opt.activeColor ?? raisedThumbBg;
        const textColor = selected
          ? opt.activeColor
            ? (opt.onActiveColor ?? colors.onTint)
            : colors.text
          : colors.subText;
        const useRaisedThumb = selected && !opt.activeColor;

        return (
          <TouchableOpacity
            key={opt.value}
            style={[
              styles.segmentThumb,
              selected && { backgroundColor: fillColor },
              useRaisedThumb && getCardShadow(colors),
            ]}
            activeOpacity={0.85}
            onPress={() => {
              if (!selected) {
                triggerSelectionHaptic();
                onChange(opt.value);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text
              style={[
                styles.segmentLabel,
                { color: textColor },
                selected && styles.segmentLabelSelected,
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function IosScreenHeader({
  colors,
  title,
  subtitle,
  right,
  style,
}: {
  colors: AppTheme;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.screenHeader, style]}>
      <View style={styles.screenHeaderTextWrap}>
        <Text style={[styles.screenTitle, { color: colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.screenSubtitle, { color: colors.subText }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.screenHeaderRight}>{right}</View> : null}
    </View>
  );
}

export function IosGroupedSection({
  colors,
  title,
  badge,
  footer,
  children,
  style,
  cardStyle,
}: {
  colors: AppTheme;
  title?: string;
  badge?: string;
  footer?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  cardStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionWrap, style]}>
      {title ? (
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionHeaderText, { color: colors.subText }]}>
            {title}
          </Text>
          {badge ? (
            <View
              style={[
                styles.sectionBadge,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={[styles.sectionBadgeText, { color: colors.subText }]}>
                {badge}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      <View
        style={[
          styles.groupedCard,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
          getCardShadow(colors),
          cardStyle,
        ]}
      >
        {children}
      </View>
      {footer ? (
        <Text style={[styles.sectionFooterText, { color: colors.subText }]}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

export function IosIconBadge({
  icon,
  color,
  backgroundColor,
  size = 30,
  iconSize = 16,
}: {
  icon: IconSymbolName;
  color: string;
  backgroundColor: string;
  size?: number;
  iconSize?: number;
}) {
  return (
    <View
      style={[
        styles.iconBadge,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.27),
          backgroundColor,
        },
      ]}
    >
      <IconSymbol name={icon} size={iconSize} color={color} />
    </View>
  );
}

export function CategoryBadge({
  color,
  icon,
  categoryName,
  size = 32,
}: {
  color: string;
  icon?: string | null;
  categoryName?: string | null;
  size?: number;
}) {
  const resolvedIcon = resolveCategoryIcon(icon, categoryName);
  const iconSize = Math.round(size * 0.52);
  const dotSize = Math.max(8, Math.round(size * 0.34));
  return (
    <View
      style={[
        styles.categoryBadgeWrap,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          backgroundColor: color + "24",
        },
      ]}
    >
      {resolvedIcon ? (
        <IconSymbol name={resolvedIcon} size={iconSize} color={color} />
      ) : (
        <View
          style={{
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
            backgroundColor: color,
          }}
        />
      )}
    </View>
  );
}

export function IosListRow({
  colors,
  icon,
  iconColor,
  iconBg,
  leading,
  label,
  subtitle,
  value,
  valueColor,
  valuePlaceholder,
  trailing,
  showChevron = false,
  showDivider = false,
  destructive = false,
  disabled = false,
  onPress,
  accessibilityLabel,
}: {
  colors: AppTheme;
  icon?: IconSymbolName;
  iconColor?: string;
  iconBg?: string;
  leading?: React.ReactNode;
  label: string;
  subtitle?: string;
  value?: string;
  valueColor?: string;
  valuePlaceholder?: string;
  trailing?: React.ReactNode;
  showChevron?: boolean;
  showDivider?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const hasLeading = Boolean(icon || leading);
  const labelColor = destructive ? colors.danger : colors.text;
  const resolvedValue = value || valuePlaceholder;
  const resolvedValueColor = value
    ? (valueColor ?? colors.text)
    : colors.subText;

  const content = (
    <View style={[styles.listRowInner, disabled && styles.rowDisabled]}>
      {showDivider ? (
        <View
          style={[
            styles.rowDivider,
            {
              backgroundColor: colors.separator,
              left: hasLeading ? 58 : 16,
            },
          ]}
        />
      ) : null}
      {leading ? (
        <View style={styles.leadingWrap}>{leading}</View>
      ) : icon ? (
        <View style={styles.leadingWrap}>
          <IosIconBadge
            icon={icon}
            color={iconColor ?? (destructive ? colors.danger : colors.tint)}
            backgroundColor={
              iconBg ?? (destructive ? colors.dangerSoft : colors.tintSoft)
            }
          />
        </View>
      ) : null}

      <View style={styles.rowTextCol}>
        <Text
          style={[styles.rowLabel, { color: labelColor }]}
          numberOfLines={2}
        >
          {label}
        </Text>
        {subtitle ? (
          <Text
            style={[styles.rowSubtitle, { color: colors.subText }]}
            numberOfLines={3}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      {resolvedValue ? (
        <Text
          style={[styles.rowValue, { color: resolvedValueColor }]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {resolvedValue}
        </Text>
      ) : null}

      {trailing ? <View style={styles.trailingWrap}>{trailing}</View> : null}

      {showChevron ? (
        <View style={styles.chevronWrap}>
          <IconSymbol name="chevron.right" size={16} color={colors.subText} />
        </View>
      ) : null}
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        activeOpacity={0.68}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
      >
        {content}
      </TouchableOpacity>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  segmentTrack: {
    flexDirection: "row",
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  segmentThumb: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  segmentLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  segmentLabelSelected: {
    fontWeight: "700",
  },
  screenHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 12,
  },
  screenHeaderTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  screenTitle: {
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  screenSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  screenHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
  },
  sectionWrap: {
    marginBottom: 18,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    marginBottom: 7,
  },
  sectionHeaderText: {
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  sectionBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  sectionBadgeText: {
    fontSize: 11,
    fontWeight: "600",
  },
  groupedCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  sectionFooterText: {
    fontSize: 12,
    lineHeight: 17,
    paddingHorizontal: 14,
    marginTop: 6,
  },
  iconBadge: {
    alignItems: "center",
    justifyContent: "center",
  },
  categoryBadgeWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  listRowInner: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowDivider: {
    position: "absolute",
    top: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  leadingWrap: {
    marginRight: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTextCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  rowLabel: {
    fontSize: 16,
    fontWeight: "500",
    lineHeight: 21,
  },
  rowSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  rowValue: {
    fontSize: 15,
    fontWeight: "500",
    maxWidth: "52%",
    textAlign: "right",
  },
  trailingWrap: {
    marginLeft: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  chevronWrap: {
    marginLeft: 6,
    alignItems: "center",
    justifyContent: "center",
  },
});
