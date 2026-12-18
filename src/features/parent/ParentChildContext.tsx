import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { parentApi, type ChildSummary } from '../../api/parent.api';
import { useAuth } from '../../auth/AuthContext';

interface ParentChildContextValue {
  childrenList: ChildSummary[];
  selectedChild: ChildSummary | null;
  selectedChildId: number | null;
  setSelectedChildId: (id: number) => void;
  isLoading: boolean;
}

const ParentChildContext = createContext<ParentChildContextValue | null>(null);

export function ParentChildProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [selectedChildId, setSelectedChildId] = useState<number | null>(null);

  const { data: childrenList = [], isLoading } = useQuery({
    queryKey: ['parent-children', user?.id],
    queryFn: () => parentApi.getMyChildren(user!.id),
    enabled: Boolean(user && user.role === 'parent'),
  });

  useEffect(() => {
    if (childrenList.length > 0 && !childrenList.some((c) => c.student.id === selectedChildId)) {
      setSelectedChildId(childrenList[0].student.id);
    }
  }, [childrenList, selectedChildId]);

  const selectedChild =
    childrenList.find((c) => c.student.id === selectedChildId) || childrenList[0] || null;

  return (
    <ParentChildContext.Provider
      value={{
        childrenList,
        selectedChild,
        selectedChildId: selectedChild?.student.id ?? null,
        setSelectedChildId,
        isLoading,
      }}
    >
      {children}
    </ParentChildContext.Provider>
  );
}

export function useParentChild(): ParentChildContextValue {
  const ctx = useContext(ParentChildContext);
  if (!ctx) {
    throw new Error('useParentChild must be used inside ParentChildProvider');
  }
  return ctx;
}
