import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  FlatList,
  SafeAreaView,
  Platform,
  StatusBar
} from 'react-native';
import { 
  collection, 
  getDocs, 
  doc, 
  getDoc, 
  query, 
  where, 
  orderBy 
} from 'firebase/firestore';
import { db, auth } from './Firebase';
import Toast from 'react-native-toast-message';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { 
  User, 
  ShoppingBag, 
  Heart, 
  Clock, 
  CheckCircle, 
  Truck, 
  MapPin, 
  LogOut, 
  Edit,
  ChevronRight
} from 'lucide-react-native';

// Premium light theme color palette
const COLORS = {
  primary: '#6366F1',
  primaryLight: '#EEF2FF',
  secondary: '#10B981',
  accent: '#F59E0B',
  background: '#FFFFFF',
  surface: '#F9FAFB',
  border: '#E5E7EB',
  text: '#1F2937',
  textSecondary: '#6B7280',
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
  info: '#3B82F6',
  pending: '#F59E0B',
  preparing: '#3B82F6',
  delivery: '#8B5CF6',
  delivered: '#10B981',
  card: '#FFFFFF',
  disabled: '#D1D5DB',
  white: '#FFFFFF',
};

export default function Profile() {
  const navigation = useNavigation();
  const [userData, setUserData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('orders');
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [profileError, setProfileError] = useState(null);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      if (!user) {
        setLoading(false);
        navigation.navigate('Login');
        return;
      }

      setProfileError(null);

      try {
        await fetchUserData(user.uid);
      } catch (error) {
        console.error("Error fetching user data:", error);
        setProfileError(error.message || 'Failed to load your profile');
      }

      // Orders, wishlist and recently viewed load independently: a failure in
      // one section must not blank out the whole profile
      const results = await Promise.allSettled([
        fetchOrders(user.uid),
        fetchWishlist(user.uid),
        loadRecentlyViewed()
      ]);

      const failures = results.filter(result => result.status === 'rejected');
      if (failures.length > 0) {
        failures.forEach(failure => console.error("Error loading profile section:", failure.reason));
        Toast.show({
          type: 'error',
          text1: 'Some profile data could not be loaded',
          text2: 'Please try again later'
        });
      }

      setLoading(false);
    }, (error) => {
      console.error("Auth state error:", error);
      setProfileError(error.message || 'Could not verify your session');
      setLoading(false);
    });

    return () => unsubscribe();
  }, [navigation]);

  const fetchUserData = async (userId) => {
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (userDoc.exists()) {
      setUserData({
        id: userDoc.id,
        ...userDoc.data()
      });
    } else {
      throw new Error('Your profile could not be found');
    }
  };

  const fetchOrders = async (userId) => {
    const ordersRef = collection(db, 'users', userId, 'orders');
    const q = query(ordersRef, orderBy('createdAt', 'desc'));
    const querySnapshot = await getDocs(q);

    const ordersData = [];
    for (const docSnapshot of querySnapshot.docs) {
      const orderData = docSnapshot.data();
      let shopName = 'Unknown Shop';

      if (orderData.shopId) {
        try {
          const shopDoc = await getDoc(doc(db, 'shops', orderData.shopId));
          if (shopDoc.exists()) {
            shopName = shopDoc.data().name;
          }
        } catch (error) {
          // An unreadable shop must not drop the order from the list
          console.error(`Error fetching shop ${orderData.shopId}:`, error);
        }
      }

      ordersData.push({
        id: docSnapshot.id,
        ...orderData,
        items: Array.isArray(orderData.items) ? orderData.items : [],
        shopName,
        createdDate: orderData.createdAt?.toDate?.() || null
      });
    }

    setOrders(ordersData);
  };

  const fetchWishlist = async (userId) => {
    const wishlistRef = collection(db, 'users', userId, 'wishlist');
    const wishlistSnapshot = await getDocs(wishlistRef);

    const wishlistItems = [];
    for (const wishlistDoc of wishlistSnapshot.docs) {
      const productId = wishlistDoc.data().productId;
      if (!productId) continue;

      try {
        const productDoc = await getDoc(doc(db, 'products', productId));

        if (productDoc.exists()) {
          wishlistItems.push({
            id: wishlistDoc.id,
            productId: productDoc.id,
            ...productDoc.data()
          });
        }
      } catch (error) {
        // Skip the unreadable product but keep the rest of the wishlist
        console.error(`Error fetching wishlist product ${productId}:`, error);
      }
    }

    setWishlist(wishlistItems);
  };

  const loadRecentlyViewed = async () => {
    try {
      const storedRecentlyViewed = await AsyncStorage.getItem('recentlyViewed');
      if (storedRecentlyViewed) {
        setRecentlyViewed(JSON.parse(storedRecentlyViewed));
      }
    } catch (error) {
      // Recently viewed is a non-critical cache: drop the corrupt value
      console.error("Error loading recently viewed items:", error);
      setRecentlyViewed([]);
      await AsyncStorage.removeItem('recentlyViewed').catch(removeError =>
        console.error("Error clearing recently viewed cache:", removeError)
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await auth.signOut();
      navigation.navigate('Home');
    } catch (error) {
      console.error("Error signing out:", error);
      Toast.show({
        type: 'error',
        text1: 'Failed to sign out',
        text2: error.message || 'Please try again'
      });
    }
  };

  const getOrderStatusIcon = (status) => {
    switch (status) {
      case 'pending':
        return <Clock size={16} color={COLORS.pending} />;
      case 'confirmed':
        return <CheckCircle size={16} color={COLORS.success} />;
      case 'preparing':
        return <Truck size={16} color={COLORS.preparing} />;
      case 'out_for_delivery':
        return <Truck size={16} color={COLORS.delivery} />;
      case 'delivered':
        return <CheckCircle size={16} color={COLORS.delivered} />;
      default:
        return <Clock size={16} color={COLORS.textSecondary} />;
    }
  };

  const getOrderStatusText = (status) => {
    if (!status) return 'UNKNOWN';
    return status.replace(/_/g, ' ').toUpperCase();
  };

  const getAvatarInitial = () => {
    if (userData?.displayName) return userData.displayName.charAt(0);
    if (userData?.firstName) return userData.firstName.charAt(0);
    return 'U';
  };

  const formatDate = (date) => {
    if (!date) return '';
    return date.toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Loading your profile...</Text>
      </View>
    );
  }

  if (!userData) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>
          {profileError || 'Error loading profile data'}
        </Text>
        <TouchableOpacity 
          style={styles.retryButton} 
          onPress={() => navigation.navigate('Login')}
        >
          <Text style={styles.retryButtonText}>Go to Login</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const renderOrderItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.orderCard}
      onPress={() => navigation.navigate('OrderDetails', { orderId: item.id })}
    >
      <View style={styles.orderHeader}>
        <View style={styles.orderStatus}>
          {getOrderStatusIcon(item.status)}
          <Text style={styles.orderStatusText}>{getOrderStatusText(item.status)}</Text>
        </View>
        <Text style={styles.orderDate}>{formatDate(item.createdDate)}</Text>
      </View>
      
      <View style={styles.orderShop}>
        <Text style={styles.orderShopLabel}>From: </Text>
        <Text style={styles.orderShopName}>{item.shopName}</Text>
      </View>
      
      <View style={styles.orderItemsPreview}>
        {(item.items || []).slice(0, 2).map((orderItem, index) => (
          <View key={index} style={styles.orderItem}>
            <View style={styles.itemImage}>
              {orderItem.imageUrl ? (
                <Image source={{ uri: orderItem.imageUrl }} style={styles.itemImageContent} />
              ) : (
                <View style={styles.itemImagePlaceholder} />
              )}
            </View>
            <View style={styles.itemDetails}>
              <Text style={styles.itemName} numberOfLines={1}>{orderItem.name}</Text>
              <Text style={styles.itemQuantity}>Qty: {orderItem.quantity}</Text>
            </View>
          </View>
        ))}
        {(item.items || []).length > 2 && (
          <View style={styles.moreItems}>
            <Text style={styles.moreItemsText}>+{item.items.length - 2} more items</Text>
          </View>
        )}
      </View>
      
      <View style={styles.orderFooter}>
        <View style={styles.orderTotal}>
          <Text style={styles.orderTotalLabel}>Total: </Text>
          <Text style={styles.orderTotalAmount}>₹{item.totalAmount?.toFixed(2) || '0.00'}</Text>
        </View>
        <View style={styles.orderDetailsBtn}>
          <Text style={styles.orderDetailsBtnText}>View Details</Text>
          <ChevronRight size={16} color={COLORS.primary} />
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderWishlistItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.wishlistItem}
      onPress={() => navigation.navigate('ProductDetails', { productId: item.productId })}
    >
      <View style={styles.wishlistItemImage}>
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={styles.wishlistItemImageContent} />
        ) : (
          <View style={styles.wishlistItemImagePlaceholder} />
        )}
      </View>
      <View style={styles.wishlistItemDetails}>
        <Text style={styles.wishlistItemName} numberOfLines={2}>{item.name}</Text>
        <View style={styles.wishlistItemPrice}>
          <Text style={styles.currentPrice}>₹{item.price}</Text>
          {item.originalPrice && (
            <Text style={styles.originalPrice}>₹{item.originalPrice}</Text>
          )}
        </View>
        <View style={styles.wishlistItemActions}>
          <TouchableOpacity style={styles.addToCartBtn}>
            <Text style={styles.addToCartBtnText}>Add to Cart</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.removeWishlistBtn}>
            <Text style={styles.removeWishlistBtnText}>Remove</Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderRecentItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.recentItem}
      onPress={() => navigation.navigate('ProductDetails', { productId: item.id })}
    >
      <View style={styles.recentItemImage}>
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={styles.recentItemImageContent} />
        ) : (
          <View style={styles.recentItemImagePlaceholder} />
        )}
      </View>
      <View style={styles.recentItemDetails}>
        <Text style={styles.recentItemName} numberOfLines={2}>{item.name}</Text>
        <View style={styles.recentItemPrice}>
          <Text style={styles.currentPrice}>₹{item.price}</Text>
          {item.originalPrice && (
            <Text style={styles.originalPrice}>₹{item.originalPrice}</Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderEmptyOrders = () => (
    <View style={styles.emptyState}>
      <ShoppingBag size={48} color={COLORS.textSecondary} />
      <Text style={styles.emptyStateTitle}>No Orders Yet</Text>
      <Text style={styles.emptyStateText}>Your orders will appear here</Text>
      <TouchableOpacity 
        style={styles.shopNowBtn} 
        onPress={() => navigation.navigate('Home')}
      >
        <Text style={styles.shopNowBtnText}>Shop Now</Text>
      </TouchableOpacity>
    </View>
  );

  const renderEmptyWishlist = () => (
    <View style={styles.emptyState}>
      <Heart size={48} color={COLORS.textSecondary} />
      <Text style={styles.emptyStateTitle}>Your Wishlist is Empty</Text>
      <Text style={styles.emptyStateText}>Save your favorite items here</Text>
      <TouchableOpacity 
        style={styles.shopNowBtn} 
        onPress={() => navigation.navigate('Home')}
      >
        <Text style={styles.shopNowBtnText}>Browse Products</Text>
      </TouchableOpacity>
    </View>
  );

  const renderEmptyRecent = () => (
    <View style={styles.emptyState}>
      <Clock size={48} color={COLORS.textSecondary} />
      <Text style={styles.emptyStateTitle}>No Recently Viewed Items</Text>
      <Text style={styles.emptyStateText}>Your recently viewed products will appear here</Text>
      <TouchableOpacity 
        style={styles.shopNowBtn} 
        onPress={() => navigation.navigate('Home')}
      >
        <Text style={styles.shopNowBtnText}>Start Shopping</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* User Profile Header */}
        <View style={styles.profileHeader}>
          <View style={styles.profileAvatar}>
            {userData.photoURL ? (
              <Image source={{ uri: userData.photoURL }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarInitial}>{getAvatarInitial()}</Text>
              </View>
            )}
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>
              {userData.displayName || `${userData.firstName} ${userData.lastName || ''}`}
            </Text>
            <Text style={styles.profileEmail}>{userData.email}</Text>
            <Text style={styles.profilePhone}>{userData.phoneNumber || 'No phone number'}</Text>
          </View>
        </View>

        {/* User Address */}
        <View style={styles.addressSection}>
          <View style={styles.sectionHeader}>
            <MapPin size={18} color={COLORS.text} />
            <Text style={styles.sectionTitle}>Delivery Address</Text>
            <TouchableOpacity style={styles.editBtn}>
              <Edit size={16} color={COLORS.primary} />
            </TouchableOpacity>
          </View>
          {userData.address ? (
            <View style={styles.addressCard}>
              <Text style={styles.addressType}>Home</Text>
              <Text style={styles.addressText}>{userData.address.formatted}</Text>
            </View>
          ) : (
            <View style={styles.noAddress}>
              <Text style={styles.noAddressText}>No address saved</Text>
              <TouchableOpacity style={styles.addAddressBtn}>
                <Text style={styles.addAddressBtnText}>Add Address</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Profile Navigation Tabs */}
        <View style={styles.profileTabs}>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === 'orders' && styles.activeTabBtn]}
            onPress={() => setActiveTab('orders')}
          >
            <ShoppingBag 
              size={18} 
              color={activeTab === 'orders' ? COLORS.primary : COLORS.textSecondary} 
            />
            <Text 
              style={[
                styles.tabBtnText, 
                activeTab === 'orders' && styles.activeTabBtnText
              ]}
            >
              My Orders
            </Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === 'wishlist' && styles.activeTabBtn]}
            onPress={() => setActiveTab('wishlist')}
          >
            <Heart 
              size={18} 
              color={activeTab === 'wishlist' ? COLORS.primary : COLORS.textSecondary} 
            />
            <Text 
              style={[
                styles.tabBtnText, 
                activeTab === 'wishlist' && styles.activeTabBtnText
              ]}
            >
              Wishlist
            </Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === 'recent' && styles.activeTabBtn]}
            onPress={() => setActiveTab('recent')}
          >
            <Clock 
              size={18} 
              color={activeTab === 'recent' ? COLORS.primary : COLORS.textSecondary} 
            />
            <Text 
              style={[
                styles.tabBtnText, 
                activeTab === 'recent' && styles.activeTabBtnText
              ]}
            >
              Recent
            </Text>
          </TouchableOpacity>
        </View>

        {/* Tab Content */}
        <View style={styles.tabContent}>
          {/* Orders Tab Content */}
          {activeTab === 'orders' && (
            orders.length === 0 ? renderEmptyOrders() : (
              <FlatList
                data={orders}
                renderItem={renderOrderItem}
                keyExtractor={item => item.id}
                scrollEnabled={false}
                contentContainerStyle={styles.ordersList}
              />
            )
          )}

          {/* Wishlist Tab Content */}
          {activeTab === 'wishlist' && (
            wishlist.length === 0 ? renderEmptyWishlist() : (
              <FlatList
                data={wishlist}
                renderItem={renderWishlistItem}
                keyExtractor={item => item.id}
                numColumns={2}
                scrollEnabled={false}
                columnWrapperStyle={styles.wishlistGrid}
                contentContainerStyle={styles.wishlistContent}
              />
            )
          )}

          {/* Recently Viewed Tab Content */}
          {activeTab === 'recent' && (
            recentlyViewed.length === 0 ? renderEmptyRecent() : (
              <FlatList
                data={recentlyViewed}
                renderItem={renderRecentItem}
                keyExtractor={item => `recent-${item.id}`}
                numColumns={2}
                scrollEnabled={false}
                columnWrapperStyle={styles.recentViewedGrid}
                contentContainerStyle={styles.recentViewedContent}
              />
            )
          )}
        </View>

        {/* Account Actions */}
        <View style={styles.accountActions}>
          <TouchableOpacity style={styles.accountActionBtn}>
            <Edit size={18} color={COLORS.text} />
            <Text style={styles.accountActionBtnText}>Edit Profile</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.accountActionBtn}>
            <MapPin size={18} color={COLORS.text} />
            <Text style={styles.accountActionBtnText}>Manage Addresses</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.accountActionBtn, styles.signOutBtn]} 
            onPress={handleSignOut}
          >
            <LogOut size={18} color={COLORS.error} />
            <Text style={[styles.accountActionBtnText, styles.signOutBtnText]}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 20,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: COLORS.text,
    fontWeight: '500',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    padding: 20,
  },
  errorText: {
    fontSize: 16,
    color: COLORS.error,
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  retryButtonText: {
    color: COLORS.white,
    fontWeight: '600',
    fontSize: 16,
  },

  // Profile Header
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 16,
  },
  profileAvatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    overflow: 'hidden',
    marginRight: 16,
    backgroundColor: COLORS.primaryLight,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: {
    fontSize: 32,
    fontWeight: '600',
    color: COLORS.primary,
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 4,
  },
  profileEmail: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  profilePhone: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },

  // Address Section
  addressSection: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text,
    marginLeft: 8,
    flex: 1,
  },
  editBtn: {
    padding: 4,
  },
  addressCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    padding: 12,
  },
  addressType: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 4,
  },
  addressText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  noAddress: {
    alignItems: 'center',
    padding: 16,
  },
  noAddressText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 12,
  },
  addAddressBtn: {
    backgroundColor: COLORS.primaryLight,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  addAddressBtnText: {
    color: COLORS.primary,
    fontWeight: '600',
    fontSize: 14,
  },

  // Profile Tabs
  profileTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    overflow: 'hidden',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    backgroundColor: COLORS.white,
  },
  activeTabBtn: {
    backgroundColor: COLORS.primaryLight,
  },
  tabBtnText: {
    marginLeft: 6,
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  activeTabBtnText: {
    color: COLORS.primary,
    fontWeight: '600',
  },

  // Tab Content
  tabContent: {
    minHeight: 200,
  },
  emptyState: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  emptyStateTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text,
    marginTop: 16,
    marginBottom: 8,
  },
  emptyStateText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 16,
  },
  shopNowBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  shopNowBtnText: {
    color: COLORS.white,
    fontWeight: '600',
    fontSize: 14,
  },

  // Orders List
  ordersList: {
    paddingBottom: 8,
  },
  orderCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  orderStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  orderStatusText: {
    marginLeft: 6,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  orderDate: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  orderShop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  orderShopLabel: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  orderShopName: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.text,
  },
  orderItemsPreview: {
    marginBottom: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    padding: 8,
  },
  orderItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  itemImage: {
    width: 40,
    height: 40,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: COLORS.border,
    marginRight: 12,
  },
  itemImageContent: {
    width: '100%',
    height: '100%',
  },
  itemImagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.border,
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.text,
    marginBottom: 2,
  },
  itemQuantity: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  moreItems: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  moreItemsText: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '500',
  },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 12,
  },
  orderTotal: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  orderTotalLabel: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  orderTotalAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  orderDetailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  orderDetailsBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
    marginRight: 4,
  },

  // Wishlist Grid
  wishlistContent: {
    paddingBottom: 8,
  },
  wishlistGrid: {
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  wishlistItem: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    width: '48%',
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    overflow: 'hidden',
  },
  wishlistItemImage: {
    height: 140,
    width: '100%',
    backgroundColor: COLORS.surface,
  },
  wishlistItemImageContent: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  wishlistItemImagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.border,
  },
  wishlistItemDetails: {
    padding: 12,
  },
  wishlistItemName: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.text,
    marginBottom: 6,
    height: 40,
  },
  wishlistItemPrice: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  currentPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
    marginRight: 8,
  },
  originalPrice: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textDecorationLine: 'line-through',
  },
  wishlistItemActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  addToCartBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    flex: 1,
    marginRight: 8,
    alignItems: 'center',
  },
  addToCartBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.white,
  },
  removeWishlistBtn: {
    backgroundColor: COLORS.surface,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeWishlistBtnText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },

  // Recently Viewed Grid
  recentViewedContent: {
    paddingBottom: 8,
  },
  recentViewedGrid: {
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  recentItem: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    width: '48%',
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    overflow: 'hidden',
  },
  recentItemImage: {
    height: 140,
    width: '100%',
    backgroundColor: COLORS.surface,
  },
  recentItemImageContent: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  recentItemImagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.border,
  },
  recentItemDetails: {
    padding: 12,
  },
  recentItemName: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.text,
    marginBottom: 6,
    height: 40,
  },
  recentItemPrice: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  // Account Actions
  accountActions: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    overflow: 'hidden',
    marginTop: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  accountActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  accountActionBtnText: {
    marginLeft: 12,
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.text,
  },
  signOutBtn: {
    borderBottomWidth: 0,
  },
  signOutBtnText: {
    color: COLORS.error,
  },
});