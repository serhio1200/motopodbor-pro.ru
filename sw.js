// Service Worker для Motopodbor.ru PRO
const CACHE_VERSION = '3.0.4'; // Желтая галочка сохранения, уведомления о просроченных проверках, интеграция с календарем
const CACHE_NAME = `motopodbor-pro-v${CACHE_VERSION}`;
const STATIC_CACHE_NAME = `motopodbor-static-v${CACHE_VERSION}`;

// Файлы для кэширования при установке
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/favicon.ico'
];

// Внешние ресурсы для кэширования
const EXTERNAL_RESOURCES = [
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.28/jspdf.plugin.autotable.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/heic2any@0.0.3/dist/heic2any.min.js'
];

// Установка Service Worker
self.addEventListener('install', (event) => {
  console.log('[SW] Установка Service Worker...');
  
  event.waitUntil(
    caches.open(STATIC_CACHE_NAME).then((cache) => {
      console.log('[SW] Кэширование статических файлов...');
      // Кэшируем основные файлы
      return cache.addAll(STATIC_ASSETS.filter(url => {
        // Проверяем, что это локальный файл
        return !url.startsWith('http');
      })).catch((error) => {
        console.log('[SW] Ошибка кэширования статических файлов:', error);
        // Продолжаем работу даже если некоторые файлы не удалось закэшировать
        return Promise.resolve();
      });
    })
  );
  
  // Активируем новый Service Worker сразу
  self.skipWaiting();
});

// Активация Service Worker
self.addEventListener('activate', (event) => {
  console.log('[SW] Активация Service Worker...');
  
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          // Удаляем старые кэши
          if (cacheName !== STATIC_CACHE_NAME && cacheName !== CACHE_NAME) {
            console.log('[SW] Удаление старого кэша:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  
  // Берем контроль над всеми клиентами
  return self.clients.claim();
});

// Перехват запросов
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  
  // Пропускаем внешние запросы к API и другие не нужные запросы
  if (
    url.origin !== self.location.origin &&
    !EXTERNAL_RESOURCES.some(resource => request.url.startsWith(resource))
  ) {
    // Для внешних запросов используем сеть
    return;
  }
  
  // Стратегия: Cache First для статических ресурсов, Network First для HTML
  if (request.mode === 'navigate' || 
      (request.method === 'GET' && request.headers.get('accept').includes('text/html'))) {
    // Для HTML используем Network First
    event.respondWith(networkFirstStrategy(request));
  } else {
    // Для других ресурсов используем Cache First
    event.respondWith(cacheFirstStrategy(request));
  }
});

// Стратегия Network First (для HTML)
async function networkFirstStrategy(request) {
  try {
    // Сначала пытаемся получить из сети
    const networkResponse = await fetch(request);
    
    // Если успешно, кэшируем ответ
    if (networkResponse && networkResponse.status === 200) {
      const cache = await caches.open(STATIC_CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    // Если сети нет, пытаемся получить из кэша
    console.log('[SW] Сеть недоступна, загрузка из кэша:', request.url);
    const cachedResponse = await caches.match(request);
    
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // Если в кэше тоже нет, возвращаем offline страницу
    if (request.mode === 'navigate') {
      const cache = await caches.open(STATIC_CACHE_NAME);
      const offlinePage = await cache.match('/index.html');
      if (offlinePage) {
        return offlinePage;
      }
    }
    
    // Последняя попытка - возвращаем простой ответ
    return new Response('Приложение работает в офлайн режиме', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

// Стратегия Cache First (для статических ресурсов)
async function cacheFirstStrategy(request) {
  // Сначала проверяем кэш
  const cachedResponse = await caches.match(request);
  
  if (cachedResponse) {
    return cachedResponse;
  }
  
  try {
    // Если в кэше нет, загружаем из сети
    const networkResponse = await fetch(request);
    
    // Кэшируем успешные ответы
    if (networkResponse && networkResponse.status === 200) {
      const cache = await caches.open(STATIC_CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    console.log('[SW] Ошибка загрузки:', request.url, error);
    
    // Если это запрос к внешнему ресурсу, который должен быть кэширован
    if (EXTERNAL_RESOURCES.some(resource => request.url.startsWith(resource))) {
      const cachedExternal = await caches.match(request);
      if (cachedExternal) {
        return cachedExternal;
      }
    }
    
    // Возвращаем ошибку
    return new Response('Ресурс недоступен в офлайн режиме', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

// Обработка сообщений от клиента
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches.keys().then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            return caches.delete(cacheName);
          })
        );
      })
    );
  }
});

console.log('[SW] Service Worker загружен');
