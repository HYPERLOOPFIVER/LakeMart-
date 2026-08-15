import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

const ACTIVE_COLOR = '#FF5722';
const INACTIVE_COLOR = '#777';

const TABS = [
  { key: 'home', label: 'Home', icon: 'home', route: 'Home' },
  { key: 'categories', label: 'Categories', icon: 'grid', route: 'Categories' },
  { key: 'orders', label: 'Orders', icon: 'receipt', route: 'Orders' },
  { key: 'account', label: 'Account', icon: 'person', route: 'Account' },
];

const BottomNavBar = ({ active, style }) => {
  const navigation = useNavigation();

  return (
    <View style={[styles.bottomNav, style]}>
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.navItem}
            onPress={() => (isActive ? null : navigation.navigate(tab.route))}
          >
            <Ionicons
              name={isActive ? tab.icon : `${tab.icon}-outline`}
              size={24}
              color={isActive ? ACTIVE_COLOR : INACTIVE_COLOR}
            />
            <Text style={[styles.navText, isActive && styles.activeNavText]}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  bottomNav: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: '#FFF',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: {
    fontSize: 12,
    color: INACTIVE_COLOR,
    marginTop: 4,
  },
  activeNavText: {
    color: ACTIVE_COLOR,
    fontWeight: '600',
  },
});

export default BottomNavBar;
