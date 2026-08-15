import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signInWithEmailAndPassword } from 'firebase/auth';
import LoginScreen from '../Login';

jest.mock('../Firebase', () => ({ auth: { name: 'test-auth' } }));
jest.mock('firebase/auth', () => ({ signInWithEmailAndPassword: jest.fn() }));

const renderLogin = () => {
  const navigation = { replace: jest.fn(), navigate: jest.fn() };
  const utils = render(<LoginScreen navigation={navigation} />);
  return { navigation, ...utils };
};

const fillForm = (email = 'user@example.com', password = 'secret123') => {
  fireEvent.changeText(screen.getByPlaceholderText('Email'), email);
  fireEvent.changeText(screen.getByPlaceholderText('Password'), password);
};

describe('LoginScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.getItem.mockResolvedValue(null);
    signInWithEmailAndPassword.mockResolvedValue({ user: { uid: 'u1' } });
  });

  it('renders the login form', () => {
    renderLogin();

    expect(screen.getByText('LakesMart')).toBeTruthy();
    expect(screen.getByPlaceholderText('Email')).toBeTruthy();
    expect(screen.getByPlaceholderText('Password')).toBeTruthy();
    expect(screen.getByText('Sign In')).toBeTruthy();
  });

  it('prefills the saved email and enables "remember me"', async () => {
    AsyncStorage.getItem.mockResolvedValue('saved@example.com');

    renderLogin();

    await waitFor(() =>
      expect(screen.getByPlaceholderText('Email').props.value).toBe('saved@example.com')
    );
    expect(AsyncStorage.getItem).toHaveBeenCalledWith('quickmart_email');

    // "Remember me" being on means the email is persisted on a successful login.
    fireEvent.changeText(screen.getByPlaceholderText('Password'), 'secret123');
    fireEvent.press(screen.getByText('Sign In'));
    await waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('quickmart_email', 'saved@example.com')
    );
  });

  it('survives a failure to read the saved email', async () => {
    AsyncStorage.getItem.mockRejectedValue(new Error('storage unavailable'));

    renderLogin();

    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(screen.getByPlaceholderText('Email').props.value).toBe('');
  });

  it('shows a validation error and does not call firebase when fields are empty', async () => {
    renderLogin();

    fireEvent.press(screen.getByText('Sign In'));

    expect(await screen.findByText('Please enter both email and password')).toBeTruthy();
    expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('shows a validation error when only the email is provided', async () => {
    renderLogin();

    fireEvent.changeText(screen.getByPlaceholderText('Email'), 'user@example.com');
    fireEvent.press(screen.getByText('Sign In'));

    expect(await screen.findByText('Please enter both email and password')).toBeTruthy();
    expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('signs in, persists the session and navigates home', async () => {
    jest.useFakeTimers();
    try {
      const { navigation } = renderLogin();
      fillForm();

      fireEvent.press(screen.getByText('Sign In'));

      await waitFor(() =>
        expect(signInWithEmailAndPassword).toHaveBeenCalledWith(
          { name: 'test-auth' },
          'user@example.com',
          'secret123'
        )
      );
      await waitFor(() =>
        expect(AsyncStorage.setItem).toHaveBeenCalledWith('isLoggedIn', 'true')
      );
      expect(navigation.replace).not.toHaveBeenCalled();

      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(navigation.replace).toHaveBeenCalledWith('Home');
    } finally {
      jest.useRealTimers();
    }
  });

  it('clears the saved email when "remember me" is off', async () => {
    renderLogin();
    fillForm();

    fireEvent.press(screen.getByText('Sign In'));

    await waitFor(() =>
      expect(AsyncStorage.removeItem).toHaveBeenCalledWith('quickmart_email')
    );
    expect(AsyncStorage.setItem).not.toHaveBeenCalledWith(
      'quickmart_email',
      'user@example.com'
    );
  });

  it('saves the email when "remember me" is toggled on', async () => {
    renderLogin();
    fillForm();

    fireEvent.press(screen.getByText('Remember me'));
    fireEvent.press(screen.getByText('Sign In'));

    await waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('quickmart_email', 'user@example.com')
    );
    expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  });

  it.each([
    ['auth/user-not-found', 'No account found with this email. Please check or sign up.'],
    ['auth/wrong-password', 'Incorrect password. Please try again.'],
    ['auth/invalid-email', 'Please enter a valid email address.'],
    ['auth/too-many-requests', 'Too many failed attempts. Please try again later.'],
    ['auth/network-request-failed', 'Login failed. Please check your information and try again.'],
  ])('maps the firebase error %s to a readable message', async (code, message) => {
    signInWithEmailAndPassword.mockRejectedValue(Object.assign(new Error('boom'), { code }));
    renderLogin();
    fillForm();

    fireEvent.press(screen.getByText('Sign In'));

    expect(await screen.findByText(message)).toBeTruthy();
    await waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('isLoggedIn', 'false')
    );
  });

  it('does not navigate when sign in fails', async () => {
    signInWithEmailAndPassword.mockRejectedValue(
      Object.assign(new Error('boom'), { code: 'auth/wrong-password' })
    );
    const { navigation } = renderLogin();
    fillForm();

    fireEvent.press(screen.getByText('Sign In'));

    await screen.findByText('Incorrect password. Please try again.');
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('re-enables the sign in button after a failed attempt', async () => {
    signInWithEmailAndPassword.mockRejectedValue(
      Object.assign(new Error('boom'), { code: 'auth/wrong-password' })
    );
    renderLogin();
    fillForm();

    fireEvent.press(screen.getByText('Sign In'));

    await screen.findByText('Incorrect password. Please try again.');
    expect(screen.getByText('Sign In')).toBeTruthy();
    expect(screen.queryByText('Signing in...')).toBeNull();
  });

  it('toggles password visibility', () => {
    renderLogin();
    const password = screen.getByPlaceholderText('Password');
    expect(password.props.secureTextEntry).toBe(true);

    fireEvent.press(screen.getByTestId('login-password-toggle'));

    expect(screen.getByPlaceholderText('Password').props.secureTextEntry).toBe(false);
  });

  it('navigates to the signup screen', () => {
    const { navigation } = renderLogin();

    fireEvent.press(screen.getByText('Create Account'));

    expect(navigation.navigate).toHaveBeenCalledWith('Signup');
  });
});
