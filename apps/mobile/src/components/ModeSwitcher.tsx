import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { AnimatedPressable } from "./AnimatedPressable";
import { colors, fonts } from "../theme/colors";

export type HomeMode = "exchange" | "money";

const modes: Array<{ key: HomeMode; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { key: "exchange", label: "Exchange", icon: "swap-horizontal-outline" },
  { key: "money", label: "Money", icon: "wallet-outline" },
];

export function ModeSwitcher({
  mode,
  onChange,
}: {
  mode: HomeMode;
  onChange: (mode: HomeMode) => void;
}) {
  return (
    <View style={styles.container} accessibilityLabel="Dashboard mode">
      {modes.map((item) => {
        const selected = mode === item.key;
        return (
          <AnimatedPressable
            key={item.key}
            style={[styles.option, selected ? styles.optionSelected : null]}
            onPress={() => onChange(item.key)}
            accessibilityRole="button"
            accessibilityLabel={`${item.label} mode`}
            accessibilityState={{ selected }}
          >
            <Ionicons name={item.icon} size={15} color={selected ? colors.cosmic950 : "#9ba9b9"} />
            <Text style={[styles.optionText, selected ? styles.optionTextSelected : null]}>{item.label}</Text>
          </AnimatedPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 218,
    maxWidth: "100%",
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: 4,
    borderWidth: 1,
    borderColor: "#26364b",
    borderRadius: 14,
    backgroundColor: "#101927",
  },
  option: {
    minWidth: 0,
    minHeight: 32,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 8,
  },
  optionSelected: {
    backgroundColor: colors.auric400,
    shadowColor: colors.auric500,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 3,
  },
  optionText: {
    color: "#a9b5c3",
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  optionTextSelected: {
    color: colors.cosmic950,
  },
});
