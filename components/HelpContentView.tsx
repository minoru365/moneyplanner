import React, { useMemo, useState } from "react";
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { IconSymbol } from "@/components/ui/IconSymbol";
import type { AppTheme } from "@/constants/Themes";
import { getHelpSections, SUPPORT_URL } from "@/lib/helpContent";

type HelpContentViewProps = {
  colors: AppTheme;
  bottomPadding: number;
  includeWatchAndSiri: boolean;
  initialExpandedIds?: string[];
  onOpenSupport?: () => void;
};

export default function HelpContentView({
  colors,
  bottomPadding,
  includeWatchAndSiri,
  initialExpandedIds,
  onOpenSupport,
}: HelpContentViewProps) {
  const sections = useMemo(
    () => getHelpSections({ includeWatchAndSiri }),
    [includeWatchAndSiri],
  );

  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const defaults = initialExpandedIds ?? [
      "basics-record",
      ...(includeWatchAndSiri ? ["siri-voice"] : []),
    ];
    return Object.fromEntries(defaults.map((id) => [id, true]));
  });

  const toggle = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenSupport = () => {
    if (onOpenSupport) {
      onOpenSupport();
      return;
    }
    void Linking.openURL(SUPPORT_URL);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: bottomPadding + 24 },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>
          使い方・ヘルプ
        </Text>
        <Text style={[styles.subtitle, { color: colors.subText }]}>
          NANBO の基本操作や便利な使い方をまとめています
        </Text>
      </View>

      {sections.map((section) => (
        <View key={section.id} style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {section.title}
            </Text>
            {section.badge ? (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: colors.track,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.badgeText, { color: colors.subText }]}>
                  {section.badge}
                </Text>
              </View>
            ) : null}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            {section.items.map((item, index) => {
              const isOpen = !!expanded[item.id];
              return (
                <View
                  key={item.id}
                  style={[
                    index > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: colors.border,
                    },
                  ]}
                >
                  <TouchableOpacity
                    style={styles.rowButton}
                    onPress={() => toggle(item.id)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                    accessibilityLabel={item.question}
                  >
                    <Text style={[styles.question, { color: colors.text }]}>
                      {item.question}
                    </Text>
                    <IconSymbol
                      name={isOpen ? "chevron.up" : "chevron.down"}
                      size={20}
                      color={colors.subText}
                    />
                  </TouchableOpacity>
                  {isOpen ? (
                    <View style={styles.answerBox}>
                      {item.body.map((paragraph, pIndex) => (
                        <Text
                          key={pIndex}
                          style={[styles.answerText, { color: colors.subText }]}
                        >
                          {paragraph}
                        </Text>
                      ))}
                      {item.tip ? (
                        <View
                          style={[
                            styles.tipBox,
                            {
                              backgroundColor: colors.background,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[styles.tipLabel, { color: colors.tint }]}
                          >
                            コツ
                          </Text>
                          <Text
                            style={[styles.tipText, { color: colors.text }]}
                          >
                            {item.tip}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      ))}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          お問い合わせ・サポート
        </Text>
        <View
          style={[
            styles.card,
            styles.supportCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.answerText, { color: colors.subText }]}>
            不具合の報告や使い方の質問は、公開サポート窓口（GitHub Issues）から受け付けています。
          </Text>
          <TouchableOpacity
            style={[styles.supportButton, { borderColor: colors.tint }]}
            onPress={handleOpenSupport}
            activeOpacity={0.75}
            accessibilityRole="link"
            accessibilityLabel="サポート窓口を開く"
          >
            <Text style={[styles.supportButtonText, { color: colors.tint }]}>
              サポート窓口を開く
            </Text>
            <IconSymbol name="chevron.right" size={18} color={colors.tint} />
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 20,
  },
  header: {
    gap: 4,
    paddingHorizontal: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  section: {
    gap: 8,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "600",
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowButton: {
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  question: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 21,
  },
  answerBox: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 8,
  },
  answerText: {
    fontSize: 14,
    lineHeight: 21,
  },
  tipBox: {
    marginTop: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    gap: 3,
  },
  tipLabel: {
    fontSize: 12,
    fontWeight: "700",
  },
  tipText: {
    fontSize: 13,
    lineHeight: 19,
  },
  supportCard: {
    padding: 14,
    gap: 12,
  },
  supportButton: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  supportButtonText: {
    fontSize: 15,
    fontWeight: "600",
  },
});
