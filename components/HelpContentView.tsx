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
import {
  IosGroupedSection,
  IosListRow,
  IosScreenHeader,
} from "@/components/ui/IosPrimitives";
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
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <IosScreenHeader
        colors={colors}
        title="ヘルプ"
        subtitle="NANBO の基本操作や便利な使い方"
      />
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottomPadding + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {sections.map((section) => (
          <IosGroupedSection
            key={section.id}
            colors={colors}
            title={section.title}
            badge={section.badge}
          >
            {section.items.map((item, index) => {
              const isOpen = !!expanded[item.id];
              return (
                <View
                  key={item.id}
                  style={[
                    index > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: colors.separator,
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
                      size={18}
                      color={colors.subText}
                    />
                  </TouchableOpacity>
                  {isOpen ? (
                    <View style={styles.answerBox}>
                      {item.body.map((paragraph, pIndex) => (
                        <Text
                          key={pIndex}
                          style={[
                            styles.answerText,
                            { color: colors.subText },
                          ]}
                        >
                          {paragraph}
                        </Text>
                      ))}
                      {item.tip ? (
                        <View
                          style={[
                            styles.tipBox,
                            {
                              backgroundColor: colors.tintSoft,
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
          </IosGroupedSection>
        ))}

        <IosGroupedSection
          colors={colors}
          title="お問い合わせ・サポート"
          footer="不具合の報告や使い方の質問は、公開サポート窓口（GitHub Issues）から受け付けています。"
        >
          <IosListRow
            colors={colors}
            icon="info.circle"
            iconColor={colors.tint}
            iconBg={colors.tintSoft}
            label="サポート窓口を開く"
            showChevron
            onPress={handleOpenSupport}
            accessibilityLabel="サポート窓口を開く"
          />
        </IosGroupedSection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  rowButton: {
    minHeight: 50,
    paddingHorizontal: 16,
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
    paddingHorizontal: 16,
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
    borderRadius: 10,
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
});
