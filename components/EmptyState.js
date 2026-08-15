import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const EmptyState = ({ icon, title, message, actionLabel, onAction, colors, style }) => (
  <View style={[styles.container, style]}>
    {icon}
    <Text style={[styles.title, colors && { color: colors.text }]}>{title}</Text>
    <Text style={[styles.message, colors && { color: colors.textSecondary }]}>{message}</Text>
    {actionLabel && onAction && (
      <TouchableOpacity
        style={[styles.button, colors && { backgroundColor: colors.primary }]}
        onPress={onAction}
      >
        <Text style={[styles.buttonText, colors && { color: colors.white }]}>{actionLabel}</Text>
      </TouchableOpacity>
    )}
  </View>
);

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
  },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  buttonText: {
    fontWeight: '600',
    fontSize: 14,
  },
});

export default EmptyState;
