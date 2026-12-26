import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";

export const AppleAuthenticationButtonType = {
  SIGN_IN: 0,
  CONTINUE: 1,
  SIGN_UP: 2,
};

export const AppleAuthenticationButtonStyle = {
  WHITE: 0,
  WHITE_OUTLINE: 1,
  BLACK: 2,
};

export const AppleAuthenticationScope = {
  FULL_NAME: 0,
  EMAIL: 1,
};

export async function isAvailableAsync() {
  return true;
}

export async function signInAsync() {
  return {
    identityToken: "mock-identity-token",
    authorizationCode: "mock-auth-code",
    fullName: { givenName: "さくら", familyName: "見本" },
  };
}

export function AppleAuthenticationButton({
  buttonStyle = AppleAuthenticationButtonStyle.BLACK,
  cornerRadius = 12,
  style,
  onPress,
}) {
  const isWhite =
    buttonStyle === AppleAuthenticationButtonStyle.WHITE ||
    buttonStyle === AppleAuthenticationButtonStyle.WHITE_OUTLINE;

  return React.createElement(
    Pressable,
    {
      onPress,
      accessibilityRole: "button",
      accessibilityLabel: "Appleでサインイン",
      style: [
        styles.button,
        {
          borderRadius: cornerRadius,
          backgroundColor: isWhite ? "#FFFFFF" : "#000000",
          borderWidth:
            buttonStyle === AppleAuthenticationButtonStyle.WHITE_OUTLINE
              ? 1
              : 0,
          borderColor: "#D1D1D6",
        },
        style,
      ],
    },
    React.createElement(
      Text,
      {
        style: [styles.label, { color: isWhite ? "#000000" : "#FFFFFF" }],
      },
      "Appleでサインイン",
    ),
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  label: {
    fontSize: 17,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
});

export default {
  AppleAuthenticationButton,
  AppleAuthenticationButtonType,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationScope,
  isAvailableAsync,
  signInAsync,
};
