// App.js
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './Firebase';
import UserOrders from './Orders';
import Home from './Home';
import LoginScreen from './Login'; // create this component if not already
import Profile from './Profile';
import Toast from 'react-native-toast-message';
import ErrorBoundary from './ErrorBoundary';

const Stack = createNativeStackNavigator();

export default function App() {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setAuthError(null);
        setUser(currentUser);
        setInitializing(false);
      },
      (error) => {
        console.error('Auth state error:', error);
        setAuthError(error);
        setUser(null);
        setInitializing(false);
      }
    );
    return () => unsubscribe();
  }, []);

  if (initializing) return null; // Or a loading spinner

  if (authError) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>Unable to sign you in</Text>
        <Text style={styles.errorMessage}>
          {authError.message || 'Please check your connection and restart the app.'}
        </Text>
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <NavigationContainer>
        <Stack.Navigator>
          {user ? (
            <Stack.Screen name="Home" component={Home}  />
          ) : (
            <Stack.Screen name="LoginScreen" component={LoginScreen} />

          )}
                    <Stack.Screen name="Orders" component={UserOrders} />
                    <Stack.Screen name="Account" component={Profile} />

        </Stack.Navigator>
      </NavigationContainer>
      <Toast />
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#FFFFFF',
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
  },
});
// Note: Ensure you have the necessary Firebase and React Navigation packages installed.