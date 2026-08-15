import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  Image, 
  Modal,
  ScrollView,
  Alert
} from 'react-native';
import { collection, query, where, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from './Firebase';
import { getAuth } from 'firebase/auth';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import BottomNavBar from './components/BottomNavBar';
import LoadingView from './components/LoadingView';
import { formatAmount, formatDate, formatDateTime, formatTime, PLACEHOLDER_IMAGE_SMALL, shortId } from './utils/format';
import {
  canCancelOrder,
  getStatusColor,
  getStatusText,
  isTimelineStepCompleted,
  ORDER_TIMELINE,
  ORDER_TIMESTAMP_ROWS,
} from './utils/orderStatus';
import { reportError, showSuccess } from './utils/toast';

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

  // Writes the status change to Firestore and mirrors it into local state.
  const updateOrder = async (orderId, updates, { successMessage, errorContext, errorMessage }) => {
    try {
      await updateDoc(doc(db, "orders", orderId), updates);

      setOrders(orders.map(order =>
        order.id === orderId ? { ...order, ...updates } : order
      ));

      showSuccess(successMessage);
      return true;
    } catch (err) {
      reportError(errorContext, err, errorMessage, 'Please try again.');
      return false;
    }
  };

  const confirmOrderReceived = (orderId) =>
    updateOrder(orderId, { status: "paymentneed", receivedAt: new Date() }, {
      successMessage: 'Order received successfully!',
      errorContext: 'Error confirming order received',
      errorMessage: 'Failed to confirm order received'
    });

  const confirmPayment = (orderId) =>
    updateOrder(orderId, { status: "payment", paymentStatus: "paid", paidAt: new Date() }, {
      successMessage: 'Payment confirmed successfully!',
      errorContext: 'Error confirming payment',
      errorMessage: 'Failed to confirm payment'
    });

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
            const cancelled = await updateOrder(orderId, {
              status: "cancelled",
              cancelledAt: new Date()
            }, {
              successMessage: 'Order cancelled successfully!',
              errorContext: 'Error cancelling order',
              errorMessage: 'Failed to cancel order'
            });

            // If we're viewing this order in detail view, close it
            if (cancelled && selectedOrder && selectedOrder.id === orderId) {
              setSelectedOrder(null);
            }

            setCancelLoading(false);
          }
        }
      ]
    );
  };

  const viewOrderDetails = (order) => {
    setSelectedOrder(order);
  };

  const renderOrderItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.orderCard}
      onPress={() => viewOrderDetails(item)}
      activeOpacity={0.8}
    >
      <View style={styles.orderHeader}>
        <View style={styles.orderIdDate}>
          <Text style={styles.orderId}>Order #{shortId(item.id)}</Text>
          <Text style={styles.orderDate}>
            {formatDate(item.createdAt)} at {' '}
            {formatTime(item.createdAt)}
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
                source={{ uri: orderItem.imageUrl || PLACEHOLDER_IMAGE_SMALL }} 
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
              {ORDER_TIMELINE.map((step, index) => (
                <TimelineStep
                  key={step.title}
                  title={step.title}
                  time={step.timeField ? formatTime(selectedOrder[step.timeField]) : null}
                  isCompleted={isTimelineStepCompleted(step, selectedOrder.status)}
                  isCancelled={selectedOrder.status === 'cancelled'}
                  isLast={index === ORDER_TIMELINE.length - 1}
                />
              ))}
            </View>
            
            <View style={styles.infoSection}>
              <Text style={styles.sectionTitle}>Order Information</Text>
              <InfoRow label="Order ID" value={selectedOrder.id} />
              <InfoRow label="Date" value={formatDateTime(selectedOrder.createdAt)} />
              <InfoRow label="Status" value={getStatusText(selectedOrder.status)} />
              <InfoRow label="Payment Method" value={selectedOrder.paymentMethod || 'N/A'} />
              <InfoRow label="Payment Status" value={selectedOrder.paymentStatus || 'N/A'} />
              
              {ORDER_TIMESTAMP_ROWS.map(({ label, field }) => (
                selectedOrder[field] ? (
                  <InfoRow key={field} label={label} value={formatDateTime(selectedOrder[field])} />
                ) : null
              ))}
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
                  source={{ uri: item.imageUrl || PLACEHOLDER_IMAGE_SMALL }} 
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
    return <LoadingView message="Loading your orders..." />;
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
      <BottomNavBar active="orders" style={styles.bottomNav} />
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
});

export default UserOrders;