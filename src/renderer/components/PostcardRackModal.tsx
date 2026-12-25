import React, { useEffect, useState } from 'react';
import type { SavedPostcard } from '../../shared/types';

interface PostcardRackModalProps {
  onClose: () => void;
  onDataWiped: () => void;
}

export const PostcardRackModal: React.FC<PostcardRackModalProps> = ({ onClose, onDataWiped }) => {
  const [cards, setCards] = useState<SavedPostcard[]>([]);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [previewCard, setPreviewCard] = useState<SavedPostcard | null>(null);

  const load = async () => {
    const list = await window.paperWing.listPostcards();
    setCards(list);
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (previewCard) {
          setPreviewCard(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewCard, onClose]);

  const handleDeleteOne = async (id: string) => {
    await window.paperWing.deletePostcard(id);
    if (previewCard?.id === id) setPreviewCard(null);
    await load();
  };

  const handleSavePng = (card: SavedPostcard) => {
    const a = document.createElement('a');
    a.href = card.pngDataUrl;
    a.download = `paper-wing-${card.createdIso.slice(0, 10)}-${card.id}.png`;
    a.click();
  };

  const handleWipeAll = async () => {
    await window.paperWing.deleteAllLocalData();
    try {
      localStorage.removeItem('paperwing:prefs');
    } catch {
      // Ignore storage errors
    }
    setCards([]);
    setConfirmWipe(false);
    onDataWiped();
  };

  return (
    <div className="welcome-overlay" style={{ zIndex: 20 }}>
      <div className="rack-modal">
        <div className="rack-head">
          <div>
            <span className="eyebrow-dark">LOCAL KEEPSAKE GALLERY</span>
            <h2>Postcard Rack ({cards.length})</h2>
          </div>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        {cards.length === 0 ? (
          <p className="welcome-lead" style={{ marginTop: 12 }}>
            No postcards kept yet. Complete a flight and choose <strong>Keep on Postcard Rack</strong> to save your
            breath-path ribbon locally on this computer.
          </p>
        ) : (
          <div className="rack-grid">
            {cards.map((c) => (
              <div key={c.id} className="rack-item">
                <img
                  src={c.pngDataUrl}
                  alt={`Flight postcard from ${c.createdIso}`}
                  className="rack-thumb"
                  title="Click to preview full postcard"
                  onClick={() => setPreviewCard(c)}
                />
                <div className="rack-meta">
                  <span>
                    {c.durationSec}s · {c.breaths} breaths · {c.lanternsLit} lanterns
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="rack-save"
                      onClick={() => handleSavePng(c)}
                    >
                      Save PNG
                    </button>
                    <button type="button" className="rack-del" onClick={() => handleDeleteOne(c.id)}>
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="rack-footer">
          {!confirmWipe ? (
            <button type="button" className="btn-secondary" onClick={() => setConfirmWipe(true)}>
              Delete All Local Data (Postcards &amp; Saved Keychain Key)
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, color: '#8f2929' }}>
                Erase all saved postcards, preferences, saved probe recordings, and any app-stored keychain key? (Your
                .env file is untouched.)
              </span>
              <button type="button" className="btn-stop" onClick={handleWipeAll}>
                Yes, Delete Everything
              </button>
              <button type="button" className="btn-secondary" onClick={() => setConfirmWipe(false)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Full-Size Postcard Lightbox Preview */}
      {previewCard && (
        <div
          className="welcome-overlay"
          style={{ zIndex: 30 }}
          onClick={() => setPreviewCard(null)}
        >
          <div className="postcard-modal postcard-lightbox" onClick={(e) => e.stopPropagation()}>
            <img
              src={previewCard.pngDataUrl}
              alt={`Full preview of flight postcard from ${previewCard.createdIso}`}
              className="postcard-canvas"
            />
            <div className="postcard-actions">
              <button type="button" className="btn-primary" onClick={() => handleSavePng(previewCard)}>
                Save PNG
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void handleDeleteOne(previewCard.id)}
              >
                Delete
              </button>
              <button type="button" className="btn-secondary" onClick={() => setPreviewCard(null)}>
                Back to Rack
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
