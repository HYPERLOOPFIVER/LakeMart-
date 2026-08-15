import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

const LoadingView = ({ message, color = '#FF5722', backgroundColor = '#f5f5f5' }) => (
  <View style={[styles.container, { backgroundColor }]}>
    <ActivityIndicator size="large" color={color} />
    {message && <Text style={styles.message}>{message}</Text>}
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  message: {
    marginTop: 15,
    fontSize: 16,
    color: '#666',
  },
});

export default LoadingView;
