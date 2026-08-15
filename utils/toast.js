import Toast from 'react-native-toast-message';

const show = (type) => (text1, text2) => Toast.show(text2 ? { type, text1, text2 } : { type, text1 });

export const showSuccess = show('success');
export const showError = show('error');
export const showInfo = show('info');
export const showWarning = show('warning');

// Logs the failure with its context and surfaces a single error toast.
export const reportError = (context, error, text1, text2) => {
  console.error(`${context}:`, error);
  showError(text1, text2);
};
