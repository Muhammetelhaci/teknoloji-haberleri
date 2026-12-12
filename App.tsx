import AsyncStorage from '@react-native-async-storage/async-storage';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

<Text style={{ fontSize: 24, fontWeight: 'bold' }}>
  BSM447 - Mobil Uygulama Projesi
</Text>

// Haber listesini çalışma anında Hacker News Algolia API'sinden çeker.
const API_URL = 'https://hn.algolia.com/api/v1/search?tags=story&query=react';
// Kaydedilen haberleri telefonda kalıcı tutmak için kullanılan AsyncStorage anahtarı.
const SAVED_KEY = 'G211210576.savedStories';

// API'den gelen ve uygulama ekranlarında kullanılan haber alanları.
type Story = {
  objectID: string;
  title: string | null;
  points: number | null;
  num_comments: number | null;
  author: string | null;
  created_at: string;
  url: string | null;
};

// Stack gezinmesindeki ekranlar ve Detay'a gönderilen haber verisi.
type RootStackParamList = {
  Tabs: undefined;
  Detail: { story: Story };
};

// Alt sekmelerde gösterilen Liste ve Kaydedilenler ekranları.
type TabParamList = {
  Stories: undefined;
  Saved: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

// Yayınlanma zamanını Detay ekranında yaklaşık gün/saat olarak gösterir.
function relativeTime(value: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  const hours = Math.floor(seconds / 3600);
  if (hours < 24) return `${hours} saat önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

// Liste ve Kaydedilenler ekranlarında tekrar kullanılan haber kartı.
function StoryCard({
  story,
  onPress,
}: {
  story: Story;
  onPress: () => void;
}) {
  const popular = (story.points ?? 0) >= 500;
  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {story.title || 'Başlıksız haber'}
        </Text>
        {popular && <View style={styles.popularBadge}><Text style={styles.popularText}>Popüler</Text></View>}
      </View>
      <View style={styles.cardMeta}>
        <Text style={styles.metaText}>▲ {story.points ?? 0} puan</Text>
        <Text style={styles.metaText}>💬 {story.num_comments ?? 0}</Text>
      </View>
    </Pressable>
  );
}

// AsyncStorage'dan kayıtları yükler ve kayıt değişikliklerini kalıcı olarak saklar.
function useSavedStories() {
  const [saved, setSaved] = useState<Story[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    // Uygulama açılırken kayıtları oku; okuma bitince boş veya kayıtlı durumu göster.
    AsyncStorage.getItem(SAVED_KEY)
      .then((value) => {
        if (value) setSaved(JSON.parse(value) as Story[]);
      })
      .catch(() => setSaved([]))
      .finally(() => setIsLoaded(true));
  }, []);

  const persist = useCallback(async (next: Story[]) => {
    // Arayüzü anında güncelle ve yeni listeyi cihaz depolamasına yaz.
    setSaved(next);
    await AsyncStorage.setItem(SAVED_KEY, JSON.stringify(next));
  }, []);

  const toggleSaved = useCallback((story: Story) => {
    // Haber kayıtlıysa çıkar; değilse listenin başına ekle.
    const exists = saved.some((item) => item.objectID === story.objectID);
    const next = exists
      ? saved.filter((item) => item.objectID !== story.objectID)
      : [story, ...saved];
    void persist(next);
  }, [persist, saved]);

  const removeSaved = useCallback((story: Story) => {
    // Onay alınmış haberi kaydedilenler listesinden kaldır.
    void persist(saved.filter((item) => item.objectID !== story.objectID));
  }, [persist, saved]);

  return { saved, isLoaded, toggleSaved, removeSaved };
}

// Liste ekranı: API verisini alır, arar/sıralar ve seçilen haberi Detay'da açar.
function StoriesScreen({ navigation, savedApi }: {
  navigation: any;
  savedApi: ReturnType<typeof useSavedStories>;
}) {
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [ascending, setAscending] = useState(true);

  const fetchStories = useCallback(async (isRefresh = false) => {
    // İlk yükleme ile aşağı çekerek yenilemenin göstergelerini ayrı yönet.
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      // Haberleri API'den al; geçersiz yanıtı hata durumuna dönüştür.
      const response = await fetch(API_URL);
      if (!response.ok) throw new Error('API yanıt vermedi');
      const data = await response.json();
      setStories(data.hits || []);
    } catch {
      setError('Bağlantı yok veya haberler alınamadı.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchStories();
  }, [fetchStories]);

  const visibleStories = useMemo(() => {
    // Türkçe duyarsız arama uygula ve başlıkları seçilen yönde sırala.
    const normalized = query.trim().toLocaleLowerCase('tr');
    const filtered = normalized
      ? stories.filter((story) => (story.title || '').toLocaleLowerCase('tr').includes(normalized))
      : [...stories];
    return filtered.sort((a, b) => {
      const left = (a.title || '').toLocaleLowerCase('tr');
      const right = (b.title || '').toLocaleLowerCase('tr');
      return ascending ? left.localeCompare(right, 'tr') : right.localeCompare(left, 'tr');
    });
  }, [ascending, query, stories]);

  // İlk istek sürerken haber listesi yerine yüklenme göstergesi çıkar.
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#ff6600" />
        <Text style={styles.loadingText}>Yükleniyor...</Text>
      </View>
    );
  }

  // İstek başarısızsa hata metni ve yeniden deneme düğmesi göster.
  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.primaryButton} onPress={() => void fetchStories()}>
          <Text style={styles.primaryButtonText}>Tekrar dene</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}

          placeholder="Teknoloji Haberleri ara..."

         

          placeholderTextColor="#888"
          style={styles.searchInput}
          autoCapitalize="none"
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} style={styles.clearButton}>
            <Text style={styles.clearText}>✕</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.toolbar}>
        <Text style={styles.countText}>{visibleStories.length} kayıt</Text>
        <Pressable
          style={styles.sortButton}
          onPress={() => setAscending((value) => !value)}
        >
          <Text style={styles.sortText}>{ascending ? 'A→Z' : 'Z→A'}</Text>
        </Pressable>
      </View>
      {visibleStories.length === 0 ? (
        <View style={styles.centered}>
          <Text style={styles.emptyText}>Sonuç bulunamadı</Text>
        </View>
      ) : (
        // FlatList haber kartlarını verimli çizer; aşağı çekme API'yi yeniler.
        <FlatList
          data={visibleStories}
          keyExtractor={(item) => item.objectID}
          renderItem={({ item }) => (
            <StoryCard
              story={item}
              onPress={() => navigation.navigate('Detail', { story: item })}
            />
          )}
          contentContainerStyle={styles.listContent}
          refreshing={refreshing}
          onRefresh={() => void fetchStories(true)}
        />
      )}
    </View>
  );
}

// Kaydedilenler ekranı: kayıtları listeler, yükleniyor ve boş durumları yönetir.
function SavedScreen({ navigation, savedApi }: {
  navigation: any;
  savedApi: ReturnType<typeof useSavedStories>;
}) {
  if (!savedApi.isLoaded) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#ff6600" />
        <Text style={styles.loadingText}>Kaydedilenler yükleniyor...</Text>
      </View>
    );
  }

  if (savedApi.saved.length === 0) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyIcon}>☆</Text>
        <Text style={styles.emptyText}>Henüz kayıt yok</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={savedApi.saved}
      keyExtractor={(item) => item.objectID}
      renderItem={({ item }) => (
        <StoryCard
          story={item}
          onPress={() => navigation.navigate('Detail', { story: item })}
        />
      )}
      contentContainerStyle={styles.listContent}
    />
  );
}

// Detay ekranı: seçilen haberi, bilgilerini ve haber işlemlerini gösterir.
function DetailScreen({ route, navigation, savedApi }: {
  route: { params: { story: Story } };
  navigation: any;
  savedApi: ReturnType<typeof useSavedStories>;
}) {
  const { story } = route.params;
  const isSaved = savedApi.saved.some((item) => item.objectID === story.objectID);

  const openStory = async () => {
    // Haber bağlantısı yoksa Hacker News üzerindeki tartışma sayfasını aç.
    const target = story.url || `https://news.ycombinator.com/item?id=${story.objectID}`;
    const supported = await Linking.canOpenURL(target);
    if (supported) await Linking.openURL(target);
  };

  const shareStory = async () => {
    // Başlığı ve bağlantıyı telefonun paylaşım menüsüne gönder.
    const target = story.url || `https://news.ycombinator.com/item?id=${story.objectID}`;
    await Share.share({
      title: story.title || 'Hacker News haberi',
      message: `${story.title || 'Hacker News haberi'}\n${target}`,
    });
  };

  useEffect(() => {
    // Üst gezinme başlığını açılan haberin başlığına göre ayarla.
    navigation.setOptions({ title: story.title || 'Haber Detayı' });
  }, [navigation, story.title]);

  return (
    <View style={styles.detailScreen}>
      <Text style={styles.detailTitle}>{story.title || 'Başlıksız haber'}</Text>
      {(story.points ?? 0) >= 500 && (
        <View style={styles.detailBadge}><Text style={styles.popularText}>Popüler</Text></View>
      )}

      <View style={styles.infoBlock}>
        <Text style={styles.infoLabel}>Yazar</Text>
        <Text style={styles.infoValue}>{story.author || 'Bilinmiyor'}</Text>
      </View>
      <View style={styles.infoBlock}>
        <Text style={styles.infoLabel}>Paylaşım</Text>
        <Text style={styles.infoValue}>{relativeTime(story.created_at)}</Text>
      </View>
      <View style={styles.infoBlock}>
        <Text style={styles.infoLabel}>Puan</Text>
        <Text style={styles.infoValue}>{story.points ?? 0}</Text>
      </View>
      <View style={styles.infoBlock}>
        <Text style={styles.infoLabel}>Yorum</Text>
        <Text style={styles.infoValue}>{story.num_comments ?? 0}</Text>
      </View>

      <Pressable style={styles.primaryButton} onPress={() => void openStory()}>
        <Text style={styles.primaryButtonText}>Haberi aç</Text>
      </Pressable>
      <Pressable
        style={[styles.primaryButton, isSaved ? styles.savedButton : styles.saveButton]}
        onPress={() => {
          if (isSaved) {
            // Kaydı kaldırmadan önce kullanıcıdan açık onay al.
            Alert.alert(
              'Kaydı kaldır',
              'Bu haberi kaydedilenlerden çıkarmak istediğinize emin misiniz?',
              [
                { text: 'Vazgeç', style: 'cancel' },
                {
                  text: 'Çıkar',
                  style: 'destructive',
                  onPress: () => savedApi.removeSaved(story),
                },
              ],
            );
            return;
          }
          savedApi.toggleSaved(story);
        }}
      >
        <Text style={styles.primaryButtonText}>{isSaved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}</Text>
      </Pressable>
      <Pressable style={styles.secondaryButton} onPress={() => void shareStory()}>
        <Text style={styles.secondaryButtonText}>Paylaş</Text>
      </Pressable>
    </View>
  );
}

// Kök uygulama: ortak kayıt durumunu ve ekranlar arası gezinmeyi kurar.
export default function App() {
  const savedApi = useSavedStories();

  function Tabs() {
    // Liste ve Kaydedilenler alt sekmelerini oluştur.
    return (
      <Tab.Navigator screenOptions={{ headerTitleAlign: 'center' }}>


        <Tab.Screen
          name="Stories"
          options={{
            title: 'Teknoloji Haber Akışı',
            tabBarLabel: 'Liste',
            tabBarIcon: ({ color, size }) => (
              <Text style={{ color, fontSize: size }}>▤</Text>
            ),
          }}
        >

          {(props) => <StoriesScreen {...props} navigation={props.navigation} savedApi={savedApi} />}
        </Tab.Screen>
        <Tab.Screen
          name="Saved"
          options={{
            title: 'Kaydedilenler',
            tabBarLabel: 'Kaydedilenler',
            tabBarIcon: ({ color, size }) => (
              <Text style={{ color, fontSize: size }}>☆</Text>
            ),
          }}
        >
          {(props) => <SavedScreen {...props} navigation={props.navigation} savedApi={savedApi} />}
        </Tab.Screen>
      </Tab.Navigator>
    );
  }

  return (
    // Stack, alt sekmelerin üstünde açılan Detay ekranını yönetir.
    <NavigationContainer>
      <StatusBar style="dark" />
      <Stack.Navigator>
        <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
        <Stack.Screen name="Detail">
          {(props) => <DetailScreen {...props} savedApi={savedApi} />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

// Ekranların ortak renklerini, boşluklarını, kart ve düğme görünümlerini tanımlar.
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f7fb' },
  listContent: { padding: 16, paddingBottom: 32 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#f5f7fb' },
  searchRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12 },
  searchInput: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dfe3ea',
    paddingHorizontal: 14,
    color: '#172033',
  },
  clearButton: { position: 'absolute', right: 28, width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  clearText: { color: '#697386', fontSize: 16 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  countText: { color: '#566175', fontWeight: '700' },
  sortButton: { backgroundColor: '#172033', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  sortText: { color: '#fff', fontWeight: '800' },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#edf0f5' },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cardTitle: { flex: 1, color: '#172033', fontSize: 16, fontWeight: '800', lineHeight: 22 },
  cardMeta: { flexDirection: 'row', gap: 16, marginTop: 12 },
  metaText: { color: '#697386', fontSize: 13 },
  popularBadge: { backgroundColor: '#ff6600', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  popularText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  loadingText: { marginTop: 10, color: '#566175' },
  errorText: { color: '#b42318', fontSize: 16, textAlign: 'center', marginBottom: 16 },
  emptyText: { color: '#697386', fontSize: 17, fontWeight: '700' },
  emptyIcon: { fontSize: 56, color: '#ff6600', marginBottom: 8 },
  detailScreen: { flex: 1, backgroundColor: '#f5f7fb', padding: 20 },
  detailTitle: { color: '#172033', fontSize: 22, fontWeight: '900', lineHeight: 29, marginBottom: 12 },
  detailBadge: { alignSelf: 'flex-start', backgroundColor: '#ff6600', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 16 },
  infoBlock: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#fff', borderRadius: 10, padding: 14, marginBottom: 8 },
  infoLabel: { color: '#697386', fontWeight: '700' },
  infoValue: { color: '#172033', fontWeight: '800' },
  primaryButton: { backgroundColor: '#ff6600', borderRadius: 12, alignItems: 'center', paddingVertical: 14, marginTop: 10 },
  primaryButtonText: { color: '#fff', fontWeight: '900', fontSize: 16 },
  saveButton: { backgroundColor: '#172033' },
  savedButton: { backgroundColor: '#697386' },
  secondaryButton: { borderRadius: 12, borderWidth: 1, borderColor: '#ff6600', alignItems: 'center', paddingVertical: 14, marginTop: 10 },
  secondaryButtonText: { color: '#c44f00', fontWeight: '900', fontSize: 16 },
});
