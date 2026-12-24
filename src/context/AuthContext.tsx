import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  generateInviteCode,
  googleProvider,
  handleFirestoreError,
  OperationType,
  safeClamp,
  testConnection,
} from '../lib/firebase';
import {
  FIELD_LIMITS,
  type AppNotification,
  type UserProfile,
  type UserRole,
} from '../types/mehfooz';

const BOOTSTRAP_ADMIN_EMAIL = 'binteiftikhar55@gmail.com';

interface PendingProfileIntent {
  role: UserRole;
  name?: string;
  area?: string;
  phone?: string;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isOfficial: boolean;
  firebaseConnected: boolean;
  notifications: AppNotification[];
  unreadCount: number;
  signInWithGoogle: (preferredRole?: UserRole) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    name: string,
    email: string,
    password: string,
    role: UserRole,
    area?: string,
    phone?: string,
  ) => Promise<void>;
  logout: () => Promise<void>;
  updateUserProfile: (updates: {
    displayName: string;
    phone: string;
    area: string;
  }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isOfficial, setIsOfficial] = useState(false);
  const [firebaseConnected, setFirebaseConnected] = useState(true);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const pendingIntentRef = useRef<PendingProfileIntent | null>(null);
  const inFlightProfileRef = useRef<Map<string, Promise<UserProfile>>>(new Map());

  useEffect(() => {
    void testConnection().then((ok) => setFirebaseConnected(ok));
  }, []);

  const ensureUserProfile = useCallback(
    async (
      firebaseUser: User,
      preferredRole: UserRole = 'citizen',
      extra?: { name?: string; area?: string; phone?: string },
    ): Promise<UserProfile> => {
      const uid = firebaseUser.uid;
      const existingFlight = inFlightProfileRef.current.get(uid);
      if (existingFlight) {
        return existingFlight;
      }

      const promise = (async () => {
        const intent = pendingIntentRef.current;
        const resolvedRole: UserRole =
          (intent?.role ?? preferredRole) === 'guardian' ? 'guardian' : 'citizen';
        const resolvedName = extra?.name ?? intent?.name;
        const resolvedArea = extra?.area ?? intent?.area;
        const resolvedPhone = extra?.phone ?? intent?.phone;

        const userRef = doc(db, 'users', uid);
        const dirRef = doc(db, 'user_directory', uid);
        let activePath = `users/${uid}`;

        try {
          await runTransaction(db, async (tx) => {
            // All reads must happen before any writes inside a Firestore transaction.
            activePath = `users/${uid}`;
            const [userSnap, dirSnap] = await Promise.all([tx.get(userRef), tx.get(dirRef)]);

            if (userSnap.exists()) {
              const existingProfile = userSnap.data() as UserProfile;
              const rawCode =
                typeof existingProfile.inviteCode === 'string' ? existingProfile.inviteCode : '';
              const validExistingCode = /^[A-Z0-9-]{6,12}$/.test(rawCode);
              const existingRoleValid =
                existingProfile.role === 'citizen' || existingProfile.role === 'guardian';
              const existingName =
                typeof existingProfile.displayName === 'string' ? existingProfile.displayName : '';
              const existingNameValid =
                existingName.length >= 1 && existingName.length <= FIELD_LIMITS.displayNameMax;

              const existingInviteRef = validExistingCode
                ? doc(db, 'invite_codes', rawCode)
                : null;
              if (existingInviteRef) {
                activePath = `invite_codes/${rawCode}`;
              }
              const existingInviteSnap = existingInviteRef
                ? await tx.get(existingInviteRef)
                : null;

              if (!dirSnap.exists() && validExistingCode && existingRoleValid && existingNameValid) {
                activePath = `user_directory/${uid}`;
                tx.set(dirRef, {
                  uid,
                  displayName: existingName,
                  role: existingProfile.role,
                  inviteCode: rawCode,
                  updatedAt: serverTimestamp(),
                });
              }

              if (
                existingInviteRef &&
                existingInviteSnap &&
                !existingInviteSnap.exists() &&
                existingRoleValid &&
                existingNameValid
              ) {
                activePath = `invite_codes/${rawCode}`;
                tx.set(existingInviteRef, {
                  code: rawCode,
                  uid,
                  displayName: existingName,
                  role: existingProfile.role,
                  createdAt: serverTimestamp(),
                });
              }
              return;
            }

            // Pick a unique CSPRNG invite code (retry up to 5 times if collision occurs).
            let inviteCode = '';
            let inviteRef: ReturnType<typeof doc> | null = null;
            for (let attempt = 0; attempt < 5; attempt++) {
              const candidate = generateInviteCode();
              const candidateRef = doc(db, 'invite_codes', candidate);
              activePath = `invite_codes/${candidate}`;
              const candidateSnap = await tx.get(candidateRef);
              if (!candidateSnap.exists()) {
                inviteCode = candidate;
                inviteRef = candidateRef;
                break;
              }
            }
            if (!inviteCode || !inviteRef) {
              throw new Error('Could not allocate a unique invite code. Please try again.');
            }

            const displayName = safeClamp(
              resolvedName ||
                firebaseUser.displayName ||
                firebaseUser.email?.split('@')[0] ||
                'Mehfooz Member',
              FIELD_LIMITS.displayNameMax,
            );
            const email = safeClamp(firebaseUser.email || 'user@mehfooz.local', FIELD_LIMITS.emailMax);

            const profileDoc: Record<string, unknown> = {
              uid,
              displayName,
              email,
              role: resolvedRole,
              inviteCode,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (resolvedPhone?.trim()) {
              profileDoc.phone = safeClamp(resolvedPhone, FIELD_LIMITS.phoneMax);
            }
            if (resolvedArea?.trim()) {
              profileDoc.area = safeClamp(resolvedArea, FIELD_LIMITS.areaMax);
            }

            activePath = `users/${uid}`;
            tx.set(userRef, profileDoc);
            if (!dirSnap.exists()) {
              activePath = `user_directory/${uid}`;
              tx.set(dirRef, {
                uid,
                displayName,
                role: resolvedRole,
                inviteCode,
                updatedAt: serverTimestamp(),
              });
            }
            activePath = `invite_codes/${inviteCode}`;
            tx.set(inviteRef, {
              code: inviteCode,
              uid,
              displayName,
              role: resolvedRole,
              createdAt: serverTimestamp(),
            });
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, activePath);
        }

        let freshSnap;
        try {
          freshSnap = await getDoc(userRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }
        const loaded = freshSnap.data() as UserProfile;
        setProfile(loaded);
        return loaded;
      })();

      inFlightProfileRef.current.set(uid, promise);
      try {
        return await promise;
      } finally {
        inFlightProfileRef.current.delete(uid);
      }
    },
    [],
  );

  const checkRoleGrants = useCallback(async (firebaseUser: User) => {
    const emailIsVerifiedAdmin =
      Boolean(firebaseUser.emailVerified) &&
      firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;

    let adminFlag = emailIsVerifiedAdmin;
    let officialFlag = emailIsVerifiedAdmin;

    try {
      const [adminSnap, officialSnap] = await Promise.all([
        getDoc(doc(db, 'admins', firebaseUser.uid)),
        getDoc(doc(db, 'officials', firebaseUser.uid)),
      ]);
      if (adminSnap.exists()) adminFlag = true;
      if (officialSnap.exists() || adminFlag) officialFlag = true;
    } catch {
      // Fall back to verified bootstrap email check if grant lookup isn't readable
    }

    setIsAdmin(adminFlag);
    setIsOfficial(officialFlag);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setIsAdmin(false);
        setIsOfficial(false);
        setNotifications([]);
        setAuthReady(true);
        return;
      }

      try {
        await ensureUserProfile(firebaseUser, pendingIntentRef.current?.role ?? 'citizen');
        await checkRoleGrants(firebaseUser);
      } catch (err) {
        console.error('Failed to hydrate user profile:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [ensureUserProfile, checkRoleGrants]);

  useEffect(() => {
    if (!authReady || !user) return;
    const path = 'notifications';
    const q = query(
      collection(db, path),
      where('recipientId', '==', user.uid),
      limit(30),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: AppNotification[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppNotification, 'id'>),
        }));
        items.sort((a, b) => {
          const at = a.createdAt?.toMillis?.() ?? 0;
          const bt = b.createdAt?.toMillis?.() ?? 0;
          return bt - at;
        });
        setNotifications(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsubscribe;
  }, [authReady, user]);

  const signInWithGoogle = async (preferredRole: UserRole = 'citizen') => {
    pendingIntentRef.current = { role: preferredRole };
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserProfile(cred.user, preferredRole);
      await checkRoleGrants(cred.user);
    } finally {
      pendingIntentRef.current = null;
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    pendingIntentRef.current = { role: 'citizen' };
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await ensureUserProfile(cred.user, 'citizen');
      await checkRoleGrants(cred.user);
    } finally {
      pendingIntentRef.current = null;
    }
  };

  const signUpWithEmail = async (
    name: string,
    email: string,
    password: string,
    role: UserRole,
    area?: string,
    phone?: string,
  ) => {
    pendingIntentRef.current = { role, name, area, phone };
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, {
        displayName: safeClamp(name, FIELD_LIMITS.displayNameMax),
      });
      await ensureUserProfile(cred.user, role, { name, area, phone });
      await checkRoleGrants(cred.user);
    } finally {
      pendingIntentRef.current = null;
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  const updateUserProfile = async (updates: {
    displayName: string;
    phone: string;
    area: string;
  }) => {
    if (!user || !profile) return;
    const cleanName = safeClamp(updates.displayName, FIELD_LIMITS.displayNameMax);
    const cleanPhone = safeClamp(updates.phone, FIELD_LIMITS.phoneMax);
    const cleanArea = safeClamp(updates.area, FIELD_LIMITS.areaMax);

    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid), {
      displayName: cleanName,
      phone: cleanPhone,
      area: cleanArea,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'user_directory', user.uid), {
      displayName: cleanName,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      setProfile({ ...profile, displayName: cleanName, phone: cleanPhone, area: cleanArea });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const markNotificationRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const refreshProfile = async () => {
    if (!user) return;
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) setProfile(snap.data() as UserProfile);
    await checkRoleGrants(user);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin,
        isOfficial,
        firebaseConnected,
        notifications,
        unreadCount,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        logout,
        updateUserProfile,
        markNotificationRead,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
