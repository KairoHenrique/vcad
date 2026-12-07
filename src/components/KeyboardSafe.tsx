import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
} from 'react-native-keyboard-controller';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Use em telas/modais com vários campos. */
  scroll?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

/**
 * Empurra o conteúdo para cima quando o teclado abre (Android + iOS).
 */
export const KeyboardSafe: React.FC<Props> = ({
  children,
  style,
  scroll = false,
  contentContainerStyle,
}) => {
  if (scroll) {
    return (
      <KeyboardAwareScrollView
        style={style}
        contentContainerStyle={contentContainerStyle}
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </KeyboardAwareScrollView>
    );
  }

  return (
    <KeyboardAvoidingView style={style} behavior="padding">
      {children}
    </KeyboardAvoidingView>
  );
};
