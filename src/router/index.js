import { createRouter, createWebHashHistory } from 'vue-router'
import Splash from '../views/Splash.vue'
import Login from '../views/Login.vue'
import Index from '../views/Index.vue'

const routes = [
  { path: '/', redirect: '/splash' },
  { path: '/splash', name: 'Splash', component: Splash },
  { path: '/login', name: 'Login', component: Login },
  { path: '/index', name: 'Index', component: Index, meta: { requiresAuth: true } }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

router.beforeEach((to, from, next) => {
  const user = JSON.parse(localStorage.getItem('wrn_user') || 'null')
  if (to.meta.requiresAuth && !user) {
    next('/login')
  } else {
    next()
  }
})

export default router
