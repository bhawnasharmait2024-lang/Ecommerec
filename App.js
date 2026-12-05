import { StatusBar } from 'expo-status-bar';
import * as SQLite from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

const databasePromise = SQLite.openDatabaseAsync('pricewise.db');

function getValueScore(offer, lowestPrice) {
  const ratingScore = Number(offer.rating) / 5;
  const priceScore = lowestPrice / Number(offer.price);
  return Math.round((ratingScore * 0.6 + priceScore * 0.4) * 100);
}

function formatPrice(value) {
  return `₹${Number(value).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function OfferCard({ offer, score, isBest, onDelete, onOpen }) {
  return (
    <View style={[styles.offerCard, isBest && styles.bestOfferCard]}>
      <View style={styles.offerTopRow}>
        <View style={styles.offerStoreWrap}>
          <Text style={styles.offerStore} numberOfLines={1}>
            {offer.store}
          </Text>
          <Text style={styles.offerRating}>★ {Number(offer.rating).toFixed(1)} / 5</Text>
        </View>
        {isBest ? (
          <View style={styles.bestBadge}>
            <Text style={styles.bestBadgeText}>BEST VALUE</Text>
          </View>
        ) : (
          <Text style={styles.scoreText}>{score} pts</Text>
        )}
      </View>
      <View style={styles.offerBottomRow}>
        <Text style={styles.offerPrice}>{formatPrice(offer.price)}</Text>
        <View style={styles.offerActions}>
          {offer.link ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onOpen(offer.link)}
              style={styles.linkButton}
            >
              <Text style={styles.linkButtonText}>View listing ↗</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${offer.store} listing`}
            onPress={() => onDelete(offer)}
            hitSlop={8}
          >
            <Text style={styles.removeButton}>Remove</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function ProductGroup({ group, onDelete, onOpen }) {
  const lowestPrice = Math.min(...group.offers.map((offer) => Number(offer.price)));
  const rankedOffers = group.offers
    .map((offer) => ({
      ...offer,
      score: getValueScore(offer, lowestPrice),
    }))
    .sort((left, right) => right.score - left.score || left.price - right.price);
  const bestOffer = rankedOffers[0];

  return (
    <View style={styles.productCard}>
      <View style={styles.productHeading}>
        <View style={styles.productIcon}>
          <Text style={styles.productIconText}>P</Text>
        </View>
        <View style={styles.productTitleWrap}>
          <Text style={styles.productName}>{group.product}</Text>
          <Text style={styles.offerCount}>
            {group.offers.length} {group.offers.length === 1 ? 'listing' : 'listings'}
          </Text>
        </View>
      </View>

      <View style={styles.recommendation}>
        <View style={styles.recommendationTop}>
          <Text style={styles.recommendationLabel}>OUR PICK</Text>
          <Text style={styles.recommendationScore}>{bestOffer.score}/100</Text>
        </View>
        <Text style={styles.recommendationStore}>{bestOffer.store}</Text>
        <Text style={styles.recommendationCopy}>
          Best balance of price and rating · {formatPrice(bestOffer.price)} · ★{' '}
          {Number(bestOffer.rating).toFixed(1)}
        </Text>
      </View>

      <View style={styles.listingsHeading}>
        <Text style={styles.listingsTitle}>Compare listings</Text>
        <Text style={styles.listingsHint}>Score</Text>
      </View>
      {rankedOffers.map((offer, index) => (
        <OfferCard
          key={offer.id}
          offer={offer}
          score={offer.score}
          isBest={index === 0}
          onDelete={onDelete}
          onOpen={onOpen}
        />
      ))}
    </View>
  );
}

export default function App() {
  const databaseRef = useRef(null);
  const [offers, setOffers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [product, setProduct] = useState('');
  const [store, setStore] = useState('');
  const [price, setPrice] = useState('');
  const [rating, setRating] = useState('');
  const [link, setLink] = useState('');

  useEffect(() => {
    let active = true;

    async function loadOffers() {
      try {
        const database = await databasePromise;
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS offers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product TEXT NOT NULL,
            store TEXT NOT NULL,
            price REAL NOT NULL,
            rating REAL NOT NULL,
            link TEXT NOT NULL DEFAULT ''
          );
        `);
        const savedOffers = await database.getAllAsync(
          'SELECT id, product, store, price, rating, link FROM offers ORDER BY id DESC'
        );
        if (active) {
          databaseRef.current = database;
          setOffers(savedOffers);
        }
      } catch {
        if (active) setError('Could not load your saved listings. Please restart the app and try again.');
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadOffers();
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => {
    const byProduct = new Map();
    for (const offer of offers) {
      const key = offer.product.trim().toLocaleLowerCase();
      if (!byProduct.has(key)) {
        byProduct.set(key, { product: offer.product, offers: [] });
      }
      byProduct.get(key).offers.push(offer);
    }
    return [...byProduct.values()].sort((left, right) =>
      left.product.localeCompare(right.product)
    );
  }, [offers]);

  async function addOffer() {
    const cleanProduct = product.trim();
    const cleanStore = store.trim();
    const numericPrice = Number(price);
    const numericRating = Number(rating);
    const cleanLink = link.trim();

    if (!cleanProduct || !cleanStore || !price.trim() || !rating.trim()) {
      setError('Add the product, store, price, and rating to compare a listing.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setError('Enter a price greater than ₹0.');
      return;
    }
    if (!Number.isFinite(numericRating) || numericRating < 0 || numericRating > 5) {
      setError('Ratings must be between 0 and 5.');
      return;
    }
    if (cleanLink && !/^https?:\/\/\S+$/i.test(cleanLink)) {
      setError('The listing link must start with http:// or https://.');
      return;
    }
    if (!databaseRef.current) {
      setError('Your saved listings are not ready yet. Please try again in a moment.');
      return;
    }

    setError('');
    setIsSaving(true);
    try {
      await databaseRef.current.runAsync(
        'INSERT INTO offers (product, store, price, rating, link) VALUES (?, ?, ?, ?, ?)',
        cleanProduct,
        cleanStore,
        numericPrice,
        numericRating,
        cleanLink
      );
      const savedOffers = await databaseRef.current.getAllAsync(
        'SELECT id, product, store, price, rating, link FROM offers ORDER BY id DESC'
      );
      setOffers(savedOffers);
      setProduct('');
      setStore('');
      setPrice('');
      setRating('');
      setLink('');
    } catch {
      setError('Could not save this listing. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }

  function confirmDelete(offer) {
    Alert.alert(
      'Remove this listing?',
      `${offer.store} · ${offer.product}`,
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => removeOffer(offer.id),
        },
      ]
    );
  }

  async function removeOffer(id) {
    if (!databaseRef.current) return;
    try {
      await databaseRef.current.runAsync('DELETE FROM offers WHERE id = ?', id);
      setOffers((current) => current.filter((offer) => offer.id !== id));
      setError('');
    } catch {
      setError('Could not remove this listing. Please try again.');
    }
  }

  async function openListing(url) {
    try {
      await Linking.openURL(url);
    } catch {
      setError('Could not open this listing link.');
    }
  }

  function renderHeader() {
    return (
      <View>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>₹</Text>
            </View>
            <Text style={styles.brandName}>PriceWise</Text>
          </View>
          <Text style={styles.eyebrow}>SHOP WITH CONFIDENCE</Text>
          <Text style={styles.title}>Compare before you buy.</Text>
          <Text style={styles.subtitle}>
            Add the same product from different stores. We’ll help you weigh the price against
            its rating.
          </Text>
        </View>

        <View style={styles.formCard}>
          <View style={styles.formHeadingRow}>
            <View>
              <Text style={styles.formEyebrow}>NEW COMPARISON</Text>
              <Text style={styles.formTitle}>Add a listing</Text>
            </View>
            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>+ NEW</Text>
            </View>
          </View>

          <Text style={styles.label}>PRODUCT NAME</Text>
          <TextInput
            accessibilityLabel="Product name"
            autoCapitalize="words"
            onChangeText={setProduct}
            placeholder="e.g. Wireless headphones"
            placeholderTextColor="#8990A4"
            returnKeyType="next"
            style={styles.input}
            value={product}
          />

          <Text style={styles.label}>STORE</Text>
          <TextInput
            accessibilityLabel="Store name"
            autoCapitalize="words"
            onChangeText={setStore}
            placeholder="e.g. Amazon"
            placeholderTextColor="#8990A4"
            returnKeyType="next"
            style={styles.input}
            value={store}
          />

          <View style={styles.fieldsRow}>
            <View style={styles.fieldColumn}>
              <Text style={styles.label}>PRICE (₹)</Text>
              <TextInput
                accessibilityLabel="Price in rupees"
                keyboardType="decimal-pad"
                onChangeText={setPrice}
                placeholder="4999"
                placeholderTextColor="#8990A4"
                style={styles.input}
                value={price}
              />
            </View>
            <View style={styles.fieldColumn}>
              <Text style={styles.label}>RATING (0–5)</Text>
              <TextInput
                accessibilityLabel="Rating out of five"
                keyboardType="decimal-pad"
                onChangeText={setRating}
                placeholder="4.5"
                placeholderTextColor="#8990A4"
                style={styles.input}
                value={rating}
              />
            </View>
          </View>

          <Text style={styles.label}>PRODUCT LINK <Text style={styles.optional}>(OPTIONAL)</Text></Text>
          <TextInput
            accessibilityLabel="Product link, optional"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            onChangeText={setLink}
            placeholder="https://..."
            placeholderTextColor="#8990A4"
            style={styles.input}
            value={link}
          />

          {error ? (
            <View accessibilityRole="alert" style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={isLoading || isSaving}
            onPress={addOffer}
            style={({ pressed }) => [
              styles.addButton,
              (isLoading || isSaving) && styles.disabledButton,
              pressed && styles.pressedButton,
            ]}
          >
            <Text style={styles.addButtonText}>
              {isSaving ? 'Saving listing…' : 'Add to comparison  →'}
            </Text>
          </Pressable>
          <Text style={styles.privacyNote}>Listings are saved privately on this device.</Text>
        </View>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>YOUR SHORTLIST</Text>
            <Text style={styles.sectionTitle}>Product comparisons</Text>
          </View>
          <View style={styles.countBadge}>
            <Text style={styles.countText}>{groups.length}</Text>
          </View>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.screen}
        >
          <FlatList
            contentContainerStyle={styles.listContent}
            data={groups}
            keyExtractor={(item) => item.product.toLocaleLowerCase()}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              isLoading ? (
                <Text style={styles.emptyState}>Loading your saved listings…</Text>
              ) : (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyIcon}>✦</Text>
                  <Text style={styles.emptyTitle}>Your comparisons start here</Text>
                  <Text style={styles.emptyCopy}>
                    Add a product listing above. Add it again from another store to compare
                    prices and ratings.
                  </Text>
                </View>
              )
            }
            ListHeaderComponent={renderHeader}
            renderItem={({ item }) => (
              <ProductGroup group={item} onDelete={confirmDelete} onOpen={openListing} />
            )}
            showsVerticalScrollIndicator={false}
          />
          <View style={styles.footer}>
            <Text style={styles.footerText}>Manual comparison · No live store data</Text>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F6F5F2',
  },
  screen: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 22,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 28,
  },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#25233E',
    marginRight: 10,
  },
  brandMarkText: {
    color: '#D5F278',
    fontSize: 20,
    fontWeight: '800',
  },
  brandName: {
    color: '#25233E',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  eyebrow: {
    color: '#726D83',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 9,
  },
  title: {
    color: '#25233E',
    fontSize: 33,
    fontWeight: '800',
    letterSpacing: -1.5,
    lineHeight: 39,
    maxWidth: 330,
  },
  subtitle: {
    color: '#69677A',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 9,
  },
  formCard: {
    padding: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECEAF0',
    borderRadius: 22,
    shadowColor: '#25233E',
    shadowOpacity: 0.05,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 7 },
    elevation: 2,
  },
  formHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 19,
  },
  formEyebrow: {
    color: '#787488',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  formTitle: {
    color: '#25233E',
    fontSize: 20,
    fontWeight: '800',
  },
  stepBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F0F5DE',
  },
  stepBadgeText: {
    color: '#566928',
    fontSize: 10,
    fontWeight: '800',
  },
  label: {
    color: '#676477',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 7,
    marginTop: 12,
  },
  optional: {
    color: '#9693A2',
    fontSize: 8,
    fontWeight: '700',
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 13,
    paddingVertical: Platform.OS === 'ios' ? 13 : 10,
    backgroundColor: '#F8F8FA',
    borderWidth: 1,
    borderColor: '#ECEAF0',
    borderRadius: 12,
    color: '#25233E',
    fontSize: 14,
  },
  fieldsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  fieldColumn: {
    flex: 1,
  },
  errorBox: {
    marginTop: 12,
    padding: 11,
    borderRadius: 10,
    backgroundColor: '#FFF0EF',
  },
  errorText: {
    color: '#A43F37',
    fontSize: 12,
    lineHeight: 17,
  },
  addButton: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#292741',
    borderRadius: 14,
    marginTop: 17,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.55,
  },
  pressedButton: {
    opacity: 0.8,
  },
  privacyNote: {
    color: '#8C8998',
    fontSize: 10,
    textAlign: 'center',
    marginTop: 10,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 29,
    marginBottom: 13,
  },
  sectionEyebrow: {
    color: '#787488',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  sectionTitle: {
    color: '#25233E',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  countBadge: {
    minWidth: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: '#E8E6EF',
  },
  countText: {
    color: '#4C4863',
    fontSize: 12,
    fontWeight: '800',
  },
  emptyCard: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#EFEEF3',
    borderRadius: 18,
    marginBottom: 14,
  },
  emptyIcon: {
    color: '#807A9A',
    fontSize: 23,
    marginBottom: 7,
  },
  emptyTitle: {
    color: '#343149',
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyCopy: {
    color: '#747184',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 6,
  },
  emptyState: {
    color: '#747184',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 18,
  },
  productCard: {
    padding: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECEAF0',
    borderRadius: 19,
    marginBottom: 13,
  },
  productHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  productIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: '#F0F5DE',
    marginRight: 10,
  },
  productIconText: {
    color: '#5D712D',
    fontWeight: '900',
  },
  productTitleWrap: {
    flex: 1,
  },
  productName: {
    color: '#25233E',
    fontSize: 15,
    fontWeight: '800',
  },
  offerCount: {
    color: '#858292',
    fontSize: 11,
    marginTop: 2,
  },
  recommendation: {
    padding: 13,
    borderRadius: 14,
    backgroundColor: '#292741',
    marginBottom: 15,
  },
  recommendationTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recommendationLabel: {
    color: '#D5F278',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  recommendationScore: {
    color: '#D5F278',
    fontSize: 11,
    fontWeight: '800',
  },
  recommendationStore: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 7,
  },
  recommendationCopy: {
    color: '#D3D0E0',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  listingsHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 8,
  },
  listingsTitle: {
    color: '#787488',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  listingsHint: {
    color: '#9794A2',
    fontSize: 10,
  },
  offerCard: {
    paddingVertical: 11,
    paddingHorizontal: 11,
    backgroundColor: '#F8F8FA',
    borderWidth: 1,
    borderColor: '#EFEDF2',
    borderRadius: 12,
    marginTop: 7,
  },
  bestOfferCard: {
    borderColor: '#DDE8B9',
    backgroundColor: '#FAFCF4',
  },
  offerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  offerStoreWrap: {
    flex: 1,
    marginRight: 8,
  },
  offerStore: {
    color: '#302E48',
    fontSize: 13,
    fontWeight: '800',
  },
  offerRating: {
    color: '#777486',
    fontSize: 10,
    marginTop: 3,
  },
  bestBadge: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    backgroundColor: '#EAF2D4',
    borderRadius: 7,
  },
  bestBadgeText: {
    color: '#55672C',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  scoreText: {
    color: '#625D76',
    fontSize: 10,
    fontWeight: '700',
  },
  offerBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 9,
  },
  offerPrice: {
    color: '#25233E',
    fontSize: 17,
    fontWeight: '900',
  },
  offerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  linkButtonText: {
    color: '#504B75',
    fontSize: 10,
    fontWeight: '700',
  },
  removeButton: {
    color: '#9B6360',
    fontSize: 10,
    fontWeight: '700',
  },
  footer: {
    paddingTop: 8,
    paddingBottom: 9,
    backgroundColor: '#F6F5F2',
  },
  footerText: {
    color: '#898696',
    fontSize: 10,
    textAlign: 'center',
  },
});
