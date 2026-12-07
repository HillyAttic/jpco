'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
  useCallback
} from 'react';
import { 
  User, 
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  AuthError,
  onIdTokenChanged
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { 
  AuthContextType, 
  UserProfile, 
  CustomClaims, 
  AuthResult, 
  SignUpData, 
  UserRole 
} from '@/types/auth.types';
import { roleManagementService } from '@/services/role-management.service';

const EnhancedAuthContext = createContext<AuthContextType | undefined>(undefined);

/** Fire-and-forget audit event; must never affect the sign-in / sign-out flow. */
const reportActivity = async (event: Record<string, unknown>) => {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = await auth.currentUser?.getIdToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    await fetch('/api/auth/activity', {
      method: 'POST',
      headers,
      body: JSON.stringify(event),
      keepalive: true,
    });
  } catch {
    // ignore
  }
};

export const useEnhancedAuth = (): AuthContextType => {
  const context = useContext(EnhancedAuthContext);
  if (!context) {
    throw new Error('useEnhancedAuth must be used within an EnhancedAuthProvider');
  }
  return context;
};

interface EnhancedAuthProviderProps {
  children: ReactNode;
}

export const EnhancedAuthProvider: React.FC<EnhancedAuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [claims, setClaims] = useState<CustomClaims | null>(null);

  // Derived state for role checks
  const isAdmin = claims?.role === 'admin' || false;
  const isManager = claims?.role === 'manager' || isAdmin;
  const isEmployee = claims?.role === 'employee' || isManager;

  /**
   * Load user profile and claims
   */
  const loadUserData = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setUserProfile(null);
      setClaims(null);
      return;
    }

    try {
      // Load user profile from Firestore
      const profile = await roleManagementService.getUserProfile(currentUser.uid);
      setUserProfile(profile);

      // Get ID token to extract custom claims
      const idTokenResult = await currentUser.getIdTokenResult();
      const customClaims: CustomClaims = {
        role: (idTokenResult.claims.role as UserRole) || profile?.role || 'employee',
        permissions: (idTokenResult.claims.permissions as string[]) || profile?.permissions || [],
        isAdmin: (idTokenResult.claims.isAdmin as boolean) || profile?.role === 'admin' || false,
        createdAt: idTokenResult.claims.createdAt as string || new Date().toISOString(),
        lastRoleUpdate: idTokenResult.claims.lastRoleUpdate as string || new Date().toISOString(),
      };

      setClaims(customClaims);
    } catch (error) {
      console.error('Error loading user data:', error);
      // Set default claims if loading fails
      setClaims({
        role: 'employee',
        permissions: [],
        isAdmin: false,
        createdAt: new Date().toISOString(),
        lastRoleUpdate: new Date().toISOString(),
      });
    }
  }, []);

  /**
   * Refresh user data manually
   */
  const refreshUserData = useCallback(async () => {
    if (user) {
      await loadUserData(user);
    }
  }, [user]);

  /**
   * Refresh user claims
   */
  const refreshClaims = useCallback(async () => {
    if (!user) return;

    try {
      // Force token refresh
      await user.getIdToken(true);

      // Inline the profile loading to avoid dependency issues
      const profile = await roleManagementService.getUserProfile(user.uid);
      setUserProfile(profile);

      const idTokenResult = await user.getIdTokenResult();
      const customClaims: CustomClaims = {
        role: (idTokenResult.claims.role as UserRole) || profile?.role || 'employee',
        permissions: (idTokenResult.claims.permissions as string[]) || profile?.permissions || [],
        isAdmin: (idTokenResult.claims.isAdmin as boolean) || profile?.role === 'admin' || false,
        createdAt: idTokenResult.claims.createdAt as string || new Date().toISOString(),
        lastRoleUpdate: idTokenResult.claims.lastRoleUpdate as string || new Date().toISOString(),
      };

      setClaims(customClaims);
    } catch (error) {
      console.error('Error refreshing claims:', error);
    }
  }, [user]);

  /**
   * Set up authentication state listener
   */
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setLoading(true);
      setUser(currentUser);
      await loadUserData(currentUser);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  /**
   * Sign in with email and password
   */
  const signIn = async (email: string, password: string): Promise<AuthResult> => {
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      
      // Update last login time
      if (userCredential.user) {
        await roleManagementService.updateUserProfile(userCredential.user.uid, {
          lastLogin: new Date() as any,
        });
      }

      return { 
        success: true, 
        user: userCredential.user 
      };
    } catch (error) {
      const authError = error as AuthError;
      void reportActivity({ type: 'login_failed', email, errorCode: authError.code });
      let errorMessage = 'An error occurred during sign in';
      
      switch (authError.code) {
        case 'auth/user-not-found':
          errorMessage = 'No user found with this email address';
          break;
        case 'auth/wrong-password':
          errorMessage = 'Incorrect password';
          break;
        case 'auth/invalid-email':
          errorMessage = 'Invalid email address';
          break;
        case 'auth/user-disabled':
          errorMessage = 'This account has been disabled';
          break;
        case 'auth/too-many-requests':
          errorMessage = 'Too many failed attempts. Please try again later';
          break;
        // Firebase returns this for BOTH "no such account" and "wrong password"
        // (email enumeration protection), so don't claim which one it is.
        case 'auth/invalid-credential':
          errorMessage = 'Incorrect email or password. If your account was just created, contact the administrator.';
          break;
        default:
          errorMessage = authError.message;
      }
      
      return { 
        success: false, 
        error: errorMessage 
      };
    }
  };

  /**
   * Sign up new user
   */
  const signUp = async (userData: SignUpData): Promise<AuthResult> => {
    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth, 
        userData.email, 
        userData.password
      );

      // Create user profile in Firestore
      await roleManagementService.createUserProfile(userCredential.user.uid, {
        email: userData.email,
        displayName: userData.displayName,
        role: userData.role || 'employee',
        department: userData.department,
        phoneNumber: userData.phoneNumber,
        createdBy: userCredential.user.uid,
      });

      return { 
        success: true, 
        user: userCredential.user 
      };
    } catch (error) {
      const authError = error as AuthError;
      let errorMessage = 'An error occurred during registration';
      
      switch (authError.code) {
        case 'auth/email-already-in-use':
          errorMessage = 'Email address is already in use';
          break;
        case 'auth/invalid-email':
          errorMessage = 'Invalid email address';
          break;
        case 'auth/weak-password':
          errorMessage = 'Password is too weak';
          break;
        default:
          errorMessage = authError.message;
      }
      
      return { 
        success: false, 
        error: errorMessage 
      };
    }
  };

  /**
   * Sign out user
   */
  const signOut = async (): Promise<void> => {
    try {
      await reportActivity({ type: 'logout' });
      await firebaseSignOut(auth);
      // Immediately clear state
      setUser(null);
      setUserProfile(null);
      setClaims(null);
      setLoading(false);
      // Force a hard reload to clear all cached state
      window.location.href = '/auth/sign-in';
    } catch (error) {
      console.error('Error signing out:', error);
      throw error;
    }
  };

  /**
   * Reset password
   */
  const resetPassword = async (email: string): Promise<{ success: boolean; error?: string }> => {
    try {
      await sendPasswordResetEmail(auth, email);
      return { success: true };
    } catch (error) {
      const authError = error as AuthError;
      let errorMessage = 'An error occurred during password reset';
      
      switch (authError.code) {
        case 'auth/user-not-found':
          errorMessage = 'No user found with this email address';
          break;
        case 'auth/invalid-email':
          errorMessage = 'Invalid email address';
          break;
        default:
          errorMessage = authError.message;
      }
      
      return { 
        success: false, 
        error: errorMessage 
      };
    }
  };

  /**
   * Check if user has specific permission
   */
  const hasPermission = useCallback((permission: string): boolean => {
    if (!claims) return false;
    return claims.permissions.includes(permission);
  }, [claims]);

  /**
   * Check if user has specific role
   */
  const hasRole = useCallback((role: UserRole | UserRole[]): boolean => {
    if (!claims) return false;
    if (Array.isArray(role)) {
      return role.includes(claims.role);
    }
    return claims.role === role;
  }, [claims]);

  const value: AuthContextType = {
    user,
    userProfile,
    loading,
    claims,
    isAdmin,
    isManager,
    isEmployee,
    signIn,
    signUp,
    signOut,
    refreshClaims,
    refreshUserData,
    resetPassword,
    hasPermission,
    hasRole,
  };

  return (
    <EnhancedAuthContext.Provider value={value}>
      {children}
    </EnhancedAuthContext.Provider>
  );
};