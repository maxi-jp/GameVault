import React from 'react';
import type { CollectionCategory } from '@videogames-db/shared';
import type { CachedCatalogGame, CachedLookupBundle } from '../db/offline-db.js';
import { CatalogGameFormModal } from './forms/CatalogGameFormModal.js';
import { CollectionEntryFormModal } from './forms/CollectionEntryFormModal.js';

interface CollectionItemFormModalProps {
  isOpen: boolean;
  mode: 'collection-item' | 'catalog-game' | 'game-override';
  initialCategory?: CollectionCategory;
  preselectedGame?: CachedCatalogGame | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  editingItem?: any | null;
  lookups: CachedLookupBundle | null;
  catalogGames: CachedCatalogGame[];
  onClose: () => void;
  onSuccess: (result?: { createdCatalogGame?: CachedCatalogGame; createdEntryId?: number }) => void;
}

export const CollectionItemFormModal: React.FC<CollectionItemFormModalProps> = ({
  isOpen,
  mode,
  initialCategory = 'games',
  preselectedGame,
  editingItem,
  lookups,
  catalogGames,
  onClose,
  onSuccess,
}) => {
  if (!isOpen) return null;

  if (mode === 'catalog-game' || mode === 'game-override') {
    return (
      <CatalogGameFormModal
        mode={mode}
        preselectedGame={preselectedGame}
        initialTitle={
          mode === 'catalog-game' && !preselectedGame ? editingItem?.title : undefined
        }
        lookups={lookups}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    );
  }

  return (
    <CollectionEntryFormModal
      initialCategory={initialCategory}
      preselectedGame={preselectedGame}
      editingItem={editingItem}
      lookups={lookups}
      catalogGames={catalogGames}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
};
