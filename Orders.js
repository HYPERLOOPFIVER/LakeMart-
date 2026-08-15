import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  Image, 
  ActivityIndicator,
  Modal,
  ScrollView,
  Alert
} from 'react-native';
import { collection, query, where, getDocs, doc, updateDoc, getDoc } from 'firebase/firestore';
import { db } from './Firebase';
import { getAuth } from 'firebase/auth';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Toast } from 'react-native-toast-message/lib/src/Toast';

const UserOrders = () => {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const auth = getAuth();
  const navigation = useNavigation();

  useEffect(() => {
    const fetchOrders = async () => {
      try {
        const userId = auth.currentUser?.uid;
        if (!userId) {
          setError("You must be logged in to view orders");
          setLoading(false);
          return;
        }

        const ordersRef = collection(db, "orders");
        const q = query(ordersRef, where("userId", "==", userId));
        const querySnapshot = await getDocs(q);
        
        const fetchedOrders = [];
        querySnapshot.forEach((doc) => {
          // Ensure totalAmount is a number when fetching from Firestore
          const orderData = doc.data();
          const normalizedOrder = {
            ...orderData,
            totalAmount: typeof orderData.totalAmount === 'number' ? orderData.totalAmount : 0,
            id: doc.id
          };
          fetchedOrders.push(normalizedOrder);
        });
        
        // Sort orders by creation date (newest first)
        fetchedOrders.sort((a, b) => b.createdAt.seconds - a.createdAt.seconds);
        
        setOrders(fetchedOrders);
        setLoading(false);
      } catch (err) {
        console.error("Error fetching orders: ", err);
        setError("Failed to load orders. Please try again later.");
        setLoading(false);
      }
    };

    fetchOrders();
  }, []);

  // Only the signed-in owner of an order may change it, and only from an
  // expected status. The same constraints must be enforced in Firestore rules.
  const getOwnedOrder = async (orderId, allowedStatuses) => {
    const userId = auth.currentUser?.uid;
    if (!userId) {
      Toast.show({
        type: 'error',
        text1: 'Please log in again to update this order'
      });
      return null;
    }

    const orderRef = doc(db, "orders", orderId);
    const orderSnap = await getDoc(orderRef);

    if (!orderSnap.exists() || orderSnap.data().userId !== userId) {
      Toast.show({
        type: 'error',
        text1: 'Order not found'
      });
      return null;
    }

    if (allowedStatuses && !allowedStatuses.includes(orderSnap.data().status)) {
      Toast.show({
        type: 'warning',
        text1: 'This order can no longer be updated'
      });
      return null;
    }

    return orderRef;
  };

  const confirmOrderReceived = async (orderId) => {
    try {
      const orderRef = await getOwnedOrder(orderId, [
        'pending', 'confirmed', 'processing', 'preparing', 'shipped', 'out_for_delivery'
      ]);
      if (!orderRef) return;

      await updateDoc(orderRef, {
        status: "paymentneed",
        receivedAt: new Date()
      });
      
      // Update local state
      setOrders(orders.map(order => 
        order.id === orderId 
          ? { ...order, status: "paymentneed", receivedAt: new Date() } 
          : order
      ));
      
      Toast.show({
        type: 'success',
        text1: 'Order received successfully!',
      });
    } catch (err) {
      console.error("Error confirming order received: ", err);
      Toast.show({
        type: 'error',
        text1: 'Failed to confirm order received',
        text2: 'Please try again.'
      });
    }
  };

  // Customers can only report that they paid; `paymentStatus` is set by the
  // shop/backend after the payment is actually verified.
  const confirmPayment = async (orderId) => {
    try {
      const orderRef = await getOwnedOrder(orderId, ['paymentneed']);
      if (!orderRef) return;

      await updateDoc(orderRef, {
        status: "payment",
        paymentReportedAt: new Date()
      });
      
      // Update local state
      setOrders(orders.map(order => 
        order.id === orderId 
          ? { ...order, status: "payment", paymentReportedAt: new Date() } 
          : order
      ));
      
      Toast.show({
        type: 'success',
        text1: 'Payment reported. The shop will confirm it shortly.',
      });
    } catch (err) {
      console.error("Error confirming payment: ", err);
      Toast.show({
        type: 'error',
        text1: 'Failed to confirm payment',
        text2: 'Please try again.'
      });
    }
  };

  const cancelOrder = async (orderId) => {
    Alert.alert(
      "Cancel Order",
      "Are you sure you want to cancel this order?",
      [
        {
          text: "No",
          style: "cancel"
        },
        {
          text: "Yes",
          onPress: async () => {
            setCancelLoading(true);
            try {
              const orderRef = await getOwnedOrder(orderId, [
                'pending', 'confirmed', 'processing', 'preparing'
              ]);
              if (!orderRef) {
                setCancelLoading(false);
                return;
              }

              await updateDoc(orderRef, {
                status: "cancelled",
                cancelledAt: new Date()
              });
              
              // Update local state
              setOrders(orders.map(order => 
                order.id === orderId 
                  ? { ...order, status: "cancelled", cancelledAt: new Date() } 
                  : order
              ));
              
              // If we're viewing this order in detail view, close it
              if (selectedOrder && selectedOrder.id === orderId) {
                setSelectedOrder(null);
              }
              
              Toast.show({
                type: 'success',
                text1: 'Order cancelled successfully!',
              });
            } catch (err) {
              console.error("Error cancelling order: ", err);
              Toast.show({
                type: 'error',
                text1: 'Failed to cancel order',
                text2: 'Please try again.'
              });
            } finally {
              setCancelLoading(false);
            }
          }
        }
      ]
    );
  };

  const viewOrderDetails = (order) => {
    setSelectedOrder(order);
  };

  const getStatusText = (status) => {
    switch(status) {
      case 'pending': return 'Order Placed';
      case 'processing': return 'Preparing';
      case 'shipped': return 'Out for Delivery';
      case 'arrived': return 'Order Arrived';
      case 'paymentneed': return 'Payment Needed';
      case 'payment': return 'Payment Complete';
      case 'delivered': return 'Delivered';
      case 'cancelled': return 'Cancelled';
      default: return status.charAt(0).toUpperCase() + status.slice(1);
    }
  };

  const getStatusColor = (status) => {
    switch(status) {
      case 'pending': return '#FFC107'; // amber
      case 'processing': return '#2196F3'; // blue
      case 'shipped': return '#9C27B0'; // purple
      case 'arrived': return '#00BCD4'; // cyan
      case 'paymentneed': return '#FF9800'; // orange
      case 'payment': return '#4CAF50'; // green
      case 'delivered': return '#8BC34A'; // light green
      case 'cancelled': return '#F44336'; // red
      default: return '#9E9E9E'; // grey
    }
  };

  const canCancelOrder = (order) => {
    return ['pending', 'processing'].includes(order.status);
  };

  // Helper to ensure amount is a number and formatted properly
  const formatAmount = (amount) => {
    if (amount === null || amount === undefined) return '0.00';
    const numAmount = typeof amount === 'number' ? amount : Number(amount);
    return isNaN(numAmount) ? '0.00' : numAmount.toFixed(2);
  };

  const renderOrderItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.orderCard}
      onPress={() => viewOrderDetails(item)}
      activeOpacity={0.8}
    >
      <View style={styles.orderHeader}>
        <View style={styles.orderIdDate}>
          <Text style={styles.orderId}>Order #{item.id.slice(0, 8)}</Text>
          <Text style={styles.orderDate}>
            {new Date(item.createdAt.seconds * 1000).toLocaleDateString()} at {' '}
            {new Date(item.createdAt.seconds * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
          </Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) }]}>
          <Text style={styles.statusBadgeText}>{getStatusText(item.status)}</Text>
        </View>
      </View>
      
      <View style={styles.orderItemsPreview}>
        {item.items.slice(0, 3).map((orderItem, index) => (
          <View key={index} style={styles.itemPreview}>
            <View style={styles.itemImageContainer}>
              <Image 
                source={{ uri: orderItem.imageUrl || "https://via.placeholder.com/100" }} 
                style={styles.itemImage} 
              />
              <View style={styles.itemQuantity}>
                <Text style={styles.itemQuantityText}>{orderItem.quantity}x</Text>
              </View>
            </View>
            <Text numberOfLines={1} style={styles.itemName}>{orderItem.name}</Text>
          </View>
        ))}
        {item.items.length > 3 && (
          <View style={styles.moreItems}>
            <Text style={styles.moreItemsText}>+{item.items.length - 3} more</Text>
          </View>
        )}
      </View>
      
      <View style={styles.orderSummary}>
        <View style={styles.orderTotal}>
          <Text style={styles.totalText}>
            Total: ₹{formatAmount(item.totalAmount)}
          </Text>
          <Text style={styles.paymentStatus}>
            {item.paymentStatus === 'paid' ? 'Paid' : 'Payment Pending'}
          </Text>
        </View>
        
        <View style={styles.orderActions}>
          {canCancelOrder(item) && (
            <TouchableOpacity 
              style={styles.btnCancel}
              onPress={() => cancelOrder(item.id)}
              disabled={cancelLoading}
            >
              <Text style={styles.btnCancelText}>
                {cancelLoading ? 'Cancelling...' : 'Cancel Order'}
              </Text>
            </TouchableOpacity>
          )}
          
          {item.status === "arrived" && (
            <TouchableOpacity 
              style={styles.btnConfirmReceived}
              onPress={() => confirmOrderReceived(item.id)}
            >
              <Text style={styles.btnConfirmText}>Got My Order</Text>
            </TouchableOpacity>
          )}
          
          {item.status === "paymentneed" && item.paymentMethod === "cash" && (
            <TouchableOpacity 
              style={styles.btnConfirmPayment}
              onPress={() => confirmPayment(item.id)}
            >
              <Text style={styles.btnConfirmText}>Paid Cash To Delivery Person</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderOrderDetailsModal = () => (
    <Modal
      visible={selectedOrder !== null}
      animationType="slide"
      transparent={false}
      onRequestClose={() => setSelectedOrder(null)}
    >
      {selectedOrder && (
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Order Details</Text>
            <TouchableOpacity onPress={() => setSelectedOrder(null)} style={styles.closeButton}>
              <Ionicons name="close" size={28} color="#333" />
            </TouchableOpacity>
          </View>
          
          <ScrollView style={styles.modalContent}>
            <View style={styles.orderStatusTimeline}>
              <TimelineStep 
                title="Order Placed"
                time={new Date(selectedOrder.createdAt.seconds * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                isCompleted={selectedOrder.status !== 'cancelled'}
                isCancelled={selectedOrder.status === 'cancelled'}
              />
              
              <TimelineStep 
                title="Processing"
                isCompleted={selectedOrder.status !== 'cancelled' && 
                  ['processing', 'shipped', 'arrived', 'paymentneed', 'payment', 'delivered'].includes(selectedOrder.status)}
                isCancelled={selectedOrder.status === 'cancelled'}
              />
              
              <TimelineStep 
                title="Out for Delivery"
                isCompleted={selectedOrder.status !== 'cancelled' && 
                  ['shipped', 'arrived', 'paymentneed', 'payment', 'delivered'].includes(selectedOrder.status)}
                isCancelled={selectedOrder.status === 'cancelled'}
              />
              
              <TimelineStep 
                title="Arrived"
                time={selectedOrder.arrivedAt ? 
                  new Date(selectedOrder.arrivedAt.seconds * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : null}
                isCompleted={selectedOrder.status !== 'cancelled' && 
                  ['arrived', 'paymentneed', 'payment', 'delivered'].includes(selectedOrder.status)}
                isCancelled={selectedOrder.status === 'cancelled'}
              />
              
              <TimelineStep 
                title="Order Received"
                time={selectedOrder.receivedAt ? 
                  new Date(selectedOrder.receivedAt.seconds * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : null}
                isCompleted={selectedOrder.status !== 'cancelled' && 
                  ['paymentneed', 'payment', 'delivered'].includes(selectedOrder.status)}
                isCancelled={selectedOrder.status === 'cancelled'}
              />
              
              <TimelineStep 
                title="Payment"
                time={selectedOrder.paidAt ? 
                  new Date(selectedOrder.paidAt.seconds * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : null}
                isCompleted={selectedOrder.status !== 'cancelled' && 
                  ['payment', 'delivered'].includes(selectedOrder.status)}
                isCancelled={selectedOrder.status === 'cancelled'}
              />
              
              <TimelineStep 
                title="Completed"
                time={selectedOrder.deliveredAt ? 
                  new Date(selectedOrder.deliveredAt.seconds * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : null}
                isCompleted={selectedOrder.status !== 'cancelled' && 
                  selectedOrder.status === 'delivered'}
                isCancelled={selectedOrder.status === 'cancelled'}
                isLast={true}
              />
            </View>
            
            <View style={styles.infoSection}>
              <Text style={styles.sectionTitle}>Order Information</Text>
              <InfoRow label="Order ID" value={selectedOrder.id} />
              <InfoRow 
                label="Date" 
                value={new Date(selectedOrder.createdAt.seconds * 1000).toLocaleString()} 
              />
              <InfoRow label="Status" value={getStatusText(selectedOrder.status)} />
              <InfoRow label="Payment Method" value={selectedOrder.paymentMethod || 'N/A'} />
              <InfoRow label="Payment Status" value={selectedOrder.paymentStatus || 'N/A'} />
              
              {selectedOrder.arrivedAt && (
                <InfoRow 
                  label="Arrived At" 
                  value={new Date(selectedOrder.arrivedAt.seconds * 1000).toLocaleString()} 
                />
              )}
              
              {selectedOrder.receivedAt && (
                <InfoRow 
                  label="Received At" 
                  value={new Date(selectedOrder.receivedAt.seconds * 1000).toLocaleString()} 
                />
              )}
              
              {selectedOrder.paidAt && (
                <InfoRow 
                  label="Paid At" 
                  value={new Date(selectedOrder.paidAt.seconds * 1000).toLocaleString()} 
                />
              )}
              
              {selectedOrder.deliveredAt && (
                <InfoRow 
                  label="Delivered At" 
                  value={new Date(selectedOrder.deliveredAt.seconds * 1000).toLocaleString()} 
                />
              )}
              
              {selectedOrder.cancelledAt && (
                <InfoRow 
                  label="Cancelled At" 
                  value={new Date(selectedOrder.cancelledAt.seconds * 1000).toLocaleString()} 
                />
              )}
            </View>
            
            <View style={styles.infoSection}>
              <Text style={styles.sectionTitle}>Shipping Address</Text>
              <Text style={styles.addressText}>{selectedOrder.shippingAddress?.name || selectedOrder.userName || 'N/A'}</Text>
              <Text style={styles.addressText}>{selectedOrder.shippingAddress?.street || selectedOrder.deliveryAddress?.street || 'N/A'}</Text>
              <Text style={styles.addressText}>
                {selectedOrder.shippingAddress?.city || selectedOrder.deliveryAddress?.city || 'N/A'}, 
                {' '}{selectedOrder.shippingAddress?.state || selectedOrder.deliveryAddress?.state || 'N/A'} 
                {' '}{selectedOrder.shippingAddress?.zip || selectedOrder.deliveryAddress?.pincode || 'N/A'}
              </Text>
              <Text style={styles.addressText}>{selectedOrder.shippingAddress?.country || 'N/A'}</Text>
              <Text style={styles.addressText}>Phone: {selectedOrder.shippingAddress?.phone || selectedOrder.deliveryAddress?.phone || 'N/A'}</Text>
            </View>
            
            <Text style={styles.sectionTitle}>Order Items</Text>
            {selectedOrder.items.map((item, index) => (
              <View key={index} style={styles.orderItemDetail}>
                <Image 
                  source={{ uri: item.imageUrl || "https://via.placeholder.com/100" }} 
                  style={styles.orderItemImage} 
                />
                <View style={styles.orderItemInfo}>
                  <Text style={styles.orderItemName}>{item.name}</Text>
                  <Text style={styles.orderItemPrice}>₹{formatAmount(item.price)} x {item.quantity}</Text>
                  <Text style={styles.orderItemSubtotal}>₹{formatAmount((item.price || 0) * (item.quantity || 0))}</Text>
                </View>
              </View>
            ))}
            
            <View style={styles.orderSummaryDetail}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Subtotal</Text>
                <Text style={styles.summaryValue}>₹{formatAmount(selectedOrder.subtotal || selectedOrder.totalAmount || 0)}</Text>
              </View>
              
              {selectedOrder.tax !== undefined && selectedOrder.tax !== null && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Tax</Text>
                  <Text style={styles.summaryValue}>₹{formatAmount(selectedOrder.tax)}</Text>
                </View>
              )}
              
              {selectedOrder.deliveryFee !== undefined && selectedOrder.deliveryFee !== null && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Delivery Fee</Text>
                  <Text style={styles.summaryValue}>₹{formatAmount(selectedOrder.deliveryFee)}</Text>
                </View>
              )}
              
              {selectedOrder.discount !== undefined && selectedOrder.discount !== null && (
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, styles.discountText]}>Discount</Text>
                  <Text style={[styles.summaryValue, styles.discountText]}>-₹{formatAmount(selectedOrder.discount)}</Text>
                </View>
              )}
              
              <View style={[styles.summaryRow, styles.totalRow]}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>₹{formatAmount(selectedOrder.totalAmount)}</Text>
              </View>
            </View>
            
            <View style={styles.modalActions}>
              {canCancelOrder(selectedOrder) && (
                <TouchableOpacity 
                  style={styles.btnCancelLarge}
                  onPress={() => {
                    cancelOrder(selectedOrder.id);
                  }}
                  disabled={cancelLoading}
                >
                  <Text style={styles.btnTextWhite}>
                    {cancelLoading ? 'Cancelling...' : 'Cancel Order'}
                  </Text>
                </TouchableOpacity>
              )}
              
              {selectedOrder.status === "arrived" && (
                <TouchableOpacity 
                  style={styles.btnConfirmReceivedLarge}
                  onPress={() => {
                    confirmOrderReceived(selectedOrder.id);
                    setSelectedOrder(null);
                  }}
                >
                  <Text style={styles.btnTextWhite}>Got My Order</Text>
                </TouchableOpacity>
              )}
              
              {selectedOrder.status === "paymentneed" && selectedOrder.paymentMethod === "cash" && (
                <TouchableOpacity 
                  style={styles.btnConfirmPaymentLarge}
                  onPress={() => {
                    confirmPayment(selectedOrder.id);
                    setSelectedOrder(null);
                  }}
                >
                  <Text style={styles.btnTextWhite}>Paid Cash To Delivery Person</Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </View>
      )}
    </Modal>
  );

  const TimelineStep = ({ title, time, isCompleted, isCancelled, isLast = false }) => (
    <View style={styles.timelineStep}>
      <View style={[
        styles.timelineIcon, 
        isCompleted ? styles.completedStep : styles.pendingStep,
        isCancelled ? styles.cancelledStep : null
      ]}>
        {isCompleted && <Ionicons name="checkmark" size={16} color="#fff" />}
      </View>
      
      {!isLast && <View style={[
        styles.timelineConnector, 
        isCompleted ? styles.completedConnector : styles.pendingConnector,
        isCancelled ? styles.cancelledConnector : null
      ]} />}
      
      <View style={styles.timelineContent}>
        <Text style={styles.timelineTitle}>{title}</Text>
        {time && <Text style={styles.timelineTime}>{time}</Text>}
      </View>
    </View>
  );

  const InfoRow = ({ label, value }) => (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}:</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF5722" />
        <Text style={styles.loadingText}>Loading your orders...</Text>
      </View>
    );
  }
  
  if (error) {
    return (
      <View style={styles.errorContainer}>
        <Ionicons name="alert-circle-outline" size={64} color="#FF5722" />
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }
  
  if (orders.length === 0) {
    return (
      <View style={styles.emptyState}>
        <Text style={styles.emptyTitle}>You haven't placed any orders yet</Text>
        <Text style={styles.emptyText}>When you place an order, it will appear here</Text>
        <TouchableOpacity
          style={styles.emptyButton}
          onPress={() => navigation.navigate('Products')}
        >
          <Text style={styles.emptyButtonText}>Start Shopping</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const renderBottomNavbar = () => (
    <View style={styles.bottomNav}>
      <TouchableOpacity 
        style={styles.navItem}
        onPress={() => navigation.navigate('Home')}
      >
        <Ionicons name="home-outline" size={24} color="#777" />
        <Text style={styles.navText}>Home</Text>
      </TouchableOpacity>
      
      <TouchableOpacity 
        style={styles.navItem}
        onPress={() => navigation.navigate('Categories')}
      >
        <Ionicons name="grid-outline" size={24} color="#777" />
        <Text style={styles.navText}>Categories</Text>
      </TouchableOpacity>
      
      <TouchableOpacity 
        style={styles.navItem}
        onPress={() => {}}
      >
        <Ionicons name="receipt" size={24} color="#FF5722" />
        <Text style={[styles.navText, styles.activeNavText]}>Orders</Text>
      </TouchableOpacity>
      
      <TouchableOpacity 
        style={styles.navItem}
        onPress={() => navigation.navigate('Account')}
      >
        <Ionicons name="person-outline" size={24} color="#777" />
        <Text style={styles.navText}>Account</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Orders</Text>
      </View>
      
      <FlatList
        data={orders}
        renderItem={renderOrderItem}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.ordersList}
        showsVerticalScrollIndicator={false}
      />
      
      {renderOrderDetailsModal()}
      {renderBottomNavbar()}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    backgroundColor: '#FF5722',
    paddingTop: 50,
    paddingBottom: 15,
    paddingHorizontal: 15,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  loadingText: {
    marginTop: 15,
    fontSize: 16,
    color: '#666',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    padding: 20,
  },
  errorText: {
    marginTop: 10,
    fontSize: 16,
    color: '#333',
    textAlign: 'center',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#f5f5f5',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
    color: '#333',
  },
  emptyText: {
    fontSize: 16,
    color: '#777',
    marginBottom: 20,
    textAlign: 'center',
  },
  emptyButton: {
    backgroundColor: '#FF5722',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  emptyButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  ordersList: {
    padding: 10,
    paddingBottom: 80, // Space for bottom navbar
  },
  orderCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 15,
    padding: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  orderIdDate: {
    flex: 1,
  },
  orderId: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
  },
  orderDate: {
    fontSize: 12,
    color: '#777',
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    justifyContent: 'center',
  },
  statusBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  orderItemsPreview: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  itemPreview: {
    marginRight: 12,
    alignItems: 'center',
    width: 70,
  },
  itemImageContainer: {
    position: 'relative',
    marginBottom: 4,
  },
  itemImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
  },
  itemQuantity: {
    position: 'absolute',
    right: -5,
    top: -5,
    backgroundColor: '#FF5722',
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemQuantityText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  itemName: {
    fontSize: 12,
    color: '#555',
    textAlign: 'center',
    width: 70,
  },
  moreItems: {
    width: 60,
    height: 60,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreItemsText: {
    color: '#666',
    fontSize: 12,
    fontWeight: '600',
  },
  orderSummary: {
    borderTopWidth: 1,
    borderTopColor: '#eee',
    paddingTop: 12,
  },
  orderTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  totalText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
  },
  paymentStatus: {
    fontSize: 14,
    color: '#666',
  },
  orderActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
  },
  btnCancel: {
    backgroundColor: '#f44336',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginLeft: 8,
  },
  btnCancelText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  btnConfirmReceived: {
    backgroundColor: '#4CAF50',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginLeft: 8,
  },
  btnConfirmPayment: {
    backgroundColor: '#2196F3',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginLeft: 8,
  },
  btnConfirmText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  // Modal styles
  modalContainer: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  modalHeader: {
    backgroundColor: '#FF5722',
    paddingTop: 50,
    paddingBottom: 15,
    paddingHorizontal: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  closeButton: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    flex: 1,
    padding: 15,
  },
  // Timeline styles
  orderStatusTimeline: {
    marginBottom: 20,
    padding: 15,
    backgroundColor: '#fff',
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  timelineStep: {
    flexDirection: 'row',
    marginBottom: 15,
  },
  timelineIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  completedStep: {
    backgroundColor: '#4CAF50',
  },
  pendingStep: {
    backgroundColor: '#9E9E9E',
  },
  cancelledStep: {
    backgroundColor: '#F44336',
  },
  timelineConnector: {
    position: 'absolute',
    left: 11,
    top: 24,
    width: 2,
    height: 30,
  },
  completedConnector: {
    backgroundColor: '#4CAF50',
  },
  pendingConnector: {
    backgroundColor: '#9E9E9E',
  },
  cancelledConnector: {
    backgroundColor: '#F44336',
  },
  timelineContent: {
    paddingLeft: 15,
    flex: 1,
  },
  timelineTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  timelineTime: {
    fontSize: 12,
    color: '#777',
  },
  // Info section styles
  infoSection: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 15,
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  infoRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  infoLabel: {
    width: 120,
    fontSize: 14,
    color: '#666',
    fontWeight: '600',
  },
  infoValue: {
    flex: 1,
    fontSize: 14,
    color: '#333',
  },
  addressText: {
    fontSize: 14,
    color: '#333',
    marginBottom: 5,
  },
  // Order item styles
  orderItemDetail: {
    flexDirection: 'row',
    padding: 12,
    backgroundColor: '#fff',
    borderRadius: 10,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  orderItemImage: {
    width: 70,
    height: 70,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
  },
  orderItemInfo: {
    flex: 1,
    paddingLeft: 15,
  },
  orderItemName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  orderItemPrice: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  orderItemSubtotal: {
    fontSize: 15,
    fontWeight: '700',
    color: '#333',
  },
  // Order summary styles
  orderSummaryDetail: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 15,
    marginTop: 10,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  totalRow: {
    borderBottomWidth: 0,
    marginTop: 5,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  summaryLabel: {
    fontSize: 14,
    color: '#666',
  },
  summaryValue: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },
  discountText: {
    color: '#4CAF50',
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  totalValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#FF5722',
  },
  // Modal actions
  modalActions: {
    marginTop: 10,
    marginBottom: 30,
  },
  btnCancelLarge: {
    backgroundColor: '#f44336',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 10,
  },
  btnConfirmReceivedLarge: {
    backgroundColor: '#4CAF50',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 10,
  },
  btnConfirmPaymentLarge: {
    backgroundColor: '#2196F3',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 10,
  },
  btnTextWhite: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  // Bottom navbar
  bottomNav: {
    flexDirection: 'row',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    height: 60,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    paddingVertical: 6,
    justifyContent: 'space-around',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 5,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  navText: {
    fontSize: 12,
    marginTop: 2,
    color: '#777',
  },
  activeNavText: {
    color: '#FF5722',
    fontWeight: '600',
 },
});

export default UserOrders;