import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

jest.mock('firebase/app', () => ({
  initializeApp: jest.fn(() => ({ name: 'created-app' })),
  getApp: jest.fn(() => ({ name: 'existing-app' })),
  getApps: jest.fn(() => []),
}));
jest.mock('firebase/auth', () => ({ getAuth: jest.fn((app) => ({ type: 'auth', app })) }));
jest.mock('firebase/firestore', () => ({ getFirestore: jest.fn((app) => ({ type: 'db', app })) }));
jest.mock('firebase/storage', () => ({ getStorage: jest.fn((app) => ({ type: 'storage', app })) }));

const loadModule = () => {
  let mod;
  jest.isolateModules(() => {
    mod = require('../Firebase');
  });
  return mod;
};

describe('Firebase', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('initializes a new app when none exists', () => {
    getApps.mockReturnValue([]);

    const { auth, db, storage } = loadModule();

    expect(initializeApp).toHaveBeenCalledTimes(1);
    expect(getApp).not.toHaveBeenCalled();
    expect(auth.app).toEqual({ name: 'created-app' });
    expect(db.app).toEqual({ name: 'created-app' });
    expect(storage.app).toEqual({ name: 'created-app' });
  });

  it('reuses the existing app instead of re-initializing', () => {
    getApps.mockReturnValue([{ name: 'existing-app' }]);

    const { auth } = loadModule();

    expect(initializeApp).not.toHaveBeenCalled();
    expect(getApp).toHaveBeenCalledTimes(1);
    expect(auth.app).toEqual({ name: 'existing-app' });
  });

  it('passes a complete firebase config to initializeApp', () => {
    getApps.mockReturnValue([]);

    loadModule();

    const config = initializeApp.mock.calls[0][0];
    expect(Object.keys(config)).toEqual(
      expect.arrayContaining([
        'apiKey',
        'authDomain',
        'projectId',
        'storageBucket',
        'messagingSenderId',
        'appId',
      ])
    );
    Object.values(config).forEach((value) => {
      expect(typeof value).toBe('string');
      expect(value.length).toBeGreaterThan(0);
    });
  });

  it('creates auth, firestore and storage from the same app instance', () => {
    getApps.mockReturnValue([]);

    loadModule();

    expect(getAuth).toHaveBeenCalledTimes(1);
    expect(getFirestore).toHaveBeenCalledTimes(1);
    expect(getStorage).toHaveBeenCalledTimes(1);
    const app = initializeApp.mock.results[0].value;
    expect(getAuth).toHaveBeenCalledWith(app);
    expect(getFirestore).toHaveBeenCalledWith(app);
    expect(getStorage).toHaveBeenCalledWith(app);
  });
});
