import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { onAuthStateChanged } from 'firebase/auth';
import App from '../App';

jest.mock('../Firebase', () => ({ auth: { name: 'test-auth' } }));
jest.mock('firebase/auth', () => ({ onAuthStateChanged: jest.fn() }));
jest.mock('../Home', () => {
  const { Text } = require('react-native');
  return () => <Text>home screen</Text>;
});
jest.mock('../Login', () => {
  const { Text } = require('react-native');
  return () => <Text>login screen</Text>;
});
jest.mock('../Orders', () => {
  const { Text } = require('react-native');
  return () => <Text>orders screen</Text>;
});
jest.mock('../Profile', () => {
  const { Text } = require('react-native');
  return () => <Text>profile screen</Text>;
});

const emitAuthState = (user) => {
  const callback = onAuthStateChanged.mock.calls[0][1];
  act(() => {
    callback(user);
  });
};

describe('App', () => {
  const unsubscribe = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    onAuthStateChanged.mockImplementation(() => unsubscribe);
  });

  it('renders nothing until the auth state is known', () => {
    render(<App />);

    expect(screen.queryByText('login screen')).toBeNull();
    expect(screen.queryByText('home screen')).toBeNull();
    expect(onAuthStateChanged).toHaveBeenCalledWith({ name: 'test-auth' }, expect.any(Function));
  });

  it('shows the login screen for a signed out user', () => {
    render(<App />);

    emitAuthState(null);

    expect(screen.getByText('login screen')).toBeTruthy();
    expect(screen.queryByText('home screen')).toBeNull();
  });

  it('shows the home screen for a signed in user', () => {
    render(<App />);

    emitAuthState({ uid: 'user-1' });

    expect(screen.getByText('home screen')).toBeTruthy();
    expect(screen.queryByText('login screen')).toBeNull();
  });

  it('swaps the initial screen when the user signs out', () => {
    render(<App />);

    emitAuthState({ uid: 'user-1' });
    expect(screen.getByText('home screen')).toBeTruthy();

    emitAuthState(null);
    expect(screen.getByText('login screen')).toBeTruthy();
  });

  it('unsubscribes from the auth listener on unmount', () => {
    const { unmount } = render(<App />);

    emitAuthState(null);
    unmount();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
