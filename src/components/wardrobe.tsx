import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Coins,
  Dices,
  Glasses,
  Images,
  Info,
  RotateCcw,
  Shirt,
  ShoppingBag,
  Smile,
  Sparkles,
  Ban,
} from "lucide-react";
import {
  balance,
  RANDOM_COST,
  netPoints,
  randomSettlement,
  purchases,
  points,
  outfits,
  props,
  hairs,
  hairColors,
  expressions,
  skinTones,
  backgrounds,
  scenes,
  sceneFor,
  recoveryWarning,
  initialLook,
  type Feature,
  type Look,
  type Outfit,
  type Prop,
} from "@/domain/avatar";
import { SceneArt } from "./avatar-scenes";
import { useApp } from "./ui";
import { AvatarArt, PropArt } from "./avatar-art";

const costumes = Object.keys(outfits) as Outfit[];
const accessories = Object.keys(props) as Prop[];
const tabs = [
  ["의상", Shirt],
  ["소품", Sparkles],
  ["배경", Images],
  ["얼굴", Smile],
  ["내 옷장", ShoppingBag],
] as const;

export function Credit({ n }: { n: number }) {
  return (
    <span className="avCredit">
      <Coins size={18} /> {points(n)}
    </span>
  );
}
export function WardrobeLink() {
  const {
    data: { wallet, me },
    go,
  } = useApp();
  // An older Edge Function may still serve the home screen during rollout.
  if (!wallet) return null;
  return (
    <button
      className="card avLink"
      aria-label="아바타 꾸미기"
      onClick={() => go("/avatar")}
    >
      <span className="avLinkArt">
        <AvatarArt look={wallet.look ?? me.avatar ?? initialLook} />
      </span>
      <span className="grow">
        <strong>아바타 꾸미기</strong>
        <small>성경 한 장, 묵상 댓글 하나에 각각 1P</small>
      </span>
      <Credit n={balance(wallet)} />
      <ChevronRight size={20} />
    </button>
  );
}

type Choose = (change: Partial<Look>) => void;
function Features({
  look,
  choose,
  backgroundOnly,
  closet = false,
}: {
  look: Look;
  choose: Choose;
  backgroundOnly?: boolean;
  closet?: boolean;
}) {
  const {
    data: { wallet },
  } = useApp();
  function palette(
    key: "hairColor" | "skin" | "background",
    label: string,
    colors: string[],
  ) {
    return (
      <div className="avPalette">
        <b>{label}</b>
        <div>
          {colors.map((color, i) => (
            <button
              key={color}
              title={
                color === "auto"
                  ? "의상에 어울리는 배경"
                  : label + " " + (i + 1)
              }
              aria-pressed={look[key] === i}
              onClick={() => choose({ [key]: i })}
            >
              <span
                style={{
                  background:
                    color === "auto"
                      ? "linear-gradient(130deg,#a6e4dd,#fff0c7,#ffaabb)"
                      : color,
                }}
              >
                {color === "auto" && <Sparkles size={15} />}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (backgroundOnly) return palette("background", "배경색", backgrounds);
  function faces(key: "hair" | "expression", label: string, list: Feature[]) {
    return (
      <>
        <h2>{label}</h2>
        <div className="avFaces">
          {list.map(({ name, price, id }, i) => {
            const owned = wallet.owned.includes(id);
            if (closet && price && !owned) return null;
            return (
              <button
                key={id}
                onClick={() => choose({ [key]: i })}
                aria-pressed={look[key] === i}
              >
                <AvatarArt mini look={{ ...look, outfit: "mint", [key]: i }} />
                <span>{name}</span>
                {price > 0 && (
                  <span className={owned ? "avFree" : "avPrice"}>
                    {!owned && <Coins size={13} />}
                    {owned ? "보유" : points(price)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </>
    );
  }
  return (
    <div className="avFeatures">
      {faces("hair", "머리 모양", hairs)}
      {palette("hairColor", "머리색", hairColors)}
      {faces("expression", "표정", expressions)}
      <button
        className="avToggle"
        aria-pressed={look.glasses}
        onClick={() => choose({ glasses: !look.glasses })}
      >
        <Glasses size={18} />
        동그란 안경
        <i />
      </button>
      {palette("skin", "피부색", skinTones)}
    </div>
  );
}

type Draft = { look: Look; visible: boolean; version: string | null };
export function Wardrobe() {
  const {
    data: { wallet, me, year },
    hasDraft,
    save,
    run,
    open,
    notify,
    busy,
  } = useApp();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState<string>("의상");
  const retry = useRef<{ body: string; id: string } | null>(null);
  const saved = wallet.look ?? me.avatar ?? initialLook;
  const { look, visible, version } = draft ?? {
    look: saved,
    visible: wallet.visible,
    version: wallet.version,
  };
  const dirty =
    visible !== wallet.visible ||
    Object.keys(saved).some(
      (k) => saved[k as keyof Look] !== look[k as keyof Look],
    );
  const available = balance(wallet);
  const fresh = purchases(look, wallet.owned);
  const cost = fresh.reduce((n, item) => n + item.price, 0);
  const short = cost > 0 && cost > available;
  const unlocked = (id: string, price: number) =>
    price === 0 || wallet.owned.includes(id);
  const choose: Choose = (change) =>
    setDraft({ version, look: { ...look, ...change }, visible });
  const canRoll = available >= RANDOM_COST;
  function randomize() {
    if (!canRoll || busy) return;
    const requestId = crypto.randomUUID();
    open({
      title: "랜덤 꾸미기",
      label: points(RANDOM_COST) + " 사용하고 돌리기",
      content: (
        <div className="avOrder">
          <div className="between">
            사용 후 잔액
            <Credit n={available - RANDOM_COST} />
          </div>
          <p>
            무료 아이템과 보유한 아이템으로 새 모습을 만들어요. 프로필에
            적용하려면 결과를 보고 저장해 주세요.
          </p>
          <small>
            돌릴 때마다 {points(RANDOM_COST)}가 차감돼요. 저장하지 않거나
            원래대로 돌려도 포인트는 돌아오지 않아요.
          </small>
        </div>
      ),
      onSubmit: async () => {
        const result = await save(
          { type: "randomAvatar", version, expectedCost: RANDOM_COST },
          undefined,
          requestId,
        );
        if (result.preview) {
          choose(result.preview);
          notify(
            "랜덤 꾸미기 −" +
              points(RANDOM_COST) +
              " · 마음에 들면 저장해 주세요.",
          );
        }
      },
    });
  }
  useEffect(() => {
    if (!dirty) return;
    hasDraft.current = { me: me.id, owner: me.id, year, path: "/avatar" };
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      hasDraft.current = null;
    };
  }, [dirty, hasDraft, me.id, year]);

  async function persist() {
    const command = {
      type: "saveAvatar",
      look,
      visible,
      version,
      expectedCost: cost,
    };
    const body = JSON.stringify(command);
    if (retry.current?.body !== body)
      retry.current = { body, id: crypto.randomUUID() };
    await save(command, undefined, retry.current.id);
    retry.current = null;
    setDraft(null);
    notify(
      cost
        ? "내 옷장에 담고 저장했어요. -" + points(cost)
        : "아바타를 저장했어요.",
    );
  }
  function confirm() {
    if (!cost) return void run(persist);
    open({
      title: "아이템 구매",
      label: points(cost) + " 사용하고 저장",
      onSubmit: persist,
      content: (
        <div className="avOrder">
          {fresh.map((item) => (
            <div className="between" key={item.id}>
              <b>{item.name}</b>
              {points(item.price)}
            </div>
          ))}
          <div className="between">
            <span>구매 후 잔액</span>
            <Credit n={available - cost} />
          </div>
          <small>{recoveryWarning}</small>
        </div>
      ),
    });
  }
  function guide() {
    open({
      title: "내 포인트",
      label: "확인",
      content: (
        <div className="avOrder">
          <div className="between">
            읽은 성경 {wallet.chapters.toLocaleString("ko-KR")}장
            <b>+{points(wallet.chapters)}</b>
          </div>
          <div className="between">
            묵상 댓글 {wallet.comments.toLocaleString("ko-KR")}개
            <b>+{points(wallet.comments)}</b>
          </div>
          <div className="between">
            아이템 구매<b>-{points(wallet.spent)}</b>
          </div>
          <div className="between">
            랜덤 꾸미기<b>-{points(wallet.randomSpent ?? 0)}</b>
          </div>
          {netPoints(wallet) < 0 && (
            <div className="between">
              다음 적립 시 정산할 금액<b>{points(-netPoints(wallet))}</b>
            </div>
          )}
          <div className="between">
            현재 잔액
            <Credit n={available} />
          </div>
          <small>
            모든 연도의 저장된 읽기 기록과 묵상 댓글을 합산해요. 다시 읽은 장도
            1장에 1P씩 쌓여요.
          </small>
          <small>
            읽기 횟수를 줄이거나 댓글을 삭제하면 그만큼 차감돼요.{" "}
            {recoveryWarning}
            회수된 아이템은 다시 구매할 수 있어요.
          </small>
          <small>
            랜덤 꾸미기는 한 번에 {points(RANDOM_COST)}예요. {randomSettlement}
          </small>
        </div>
      ),
    });
  }
  const closet = tab === "내 옷장";
  const theme = sceneFor(look.background);
  function grid(kind: "outfit" | "prop" | "background") {
    const isOutfit = kind === "outfit";
    const items = isOutfit
      ? costumes.map((id) => ({ id, ...outfits[id] }))
      : kind === "prop"
        ? accessories.map((id) => ({ id, ...props[id] }))
        : scenes;
    return (
      <div className="avGrid">
        {items
          .filter(({ id, price }) => !closet || unlocked(id, price))
          .map((item) => {
            const { id, name, price } = item;
            const scene = "index" in item ? item : undefined;
            const active = scene
              ? look.background === scene.index
              : look[kind] === id;
            const owned = wallet.owned.includes(id);
            const label = owned ? "보유" : !price ? "무료" : points(price);
            return (
              <button
                key={id}
                aria-pressed={active}
                className="avTile"
                onClick={() =>
                  choose(
                    scene
                      ? { background: scene.index }
                      : isOutfit
                        ? { outfit: id as Outfit }
                        : { prop: id as Prop },
                  )
                }
              >
                <span className={scene ? "avThumb avScene" : "avThumb"}>
                  {scene ? (
                    <SceneArt scene={scene} />
                  ) : isOutfit ? (
                    <AvatarArt
                      look={{
                        ...look,
                        outfit: id as Outfit,
                        prop: "none",
                        background: 0,
                      }}
                    />
                  ) : id === "none" ? (
                    <Ban size={28} />
                  ) : (
                    <PropArt item={id as Prop} />
                  )}
                </span>
                {active && (
                  <span className="avTick">
                    <Check size={14} />
                  </span>
                )}
                <b>{name}</b>
                <span className={price && !owned ? "avPrice" : "avFree"}>
                  {!!price && !owned && <Coins size={14} />}
                  {label}
                </span>
              </button>
            );
          })}
      </div>
    );
  }
  return (
    <>
      <div className="avTitle between">
        <h1>아바타 꾸미기</h1>
        <button
          onClick={guide}
          className="avBalance"
          aria-label={"포인트 내역 " + points(available)}
        >
          <Credit n={available} />
          <Info size={17} />
        </button>
      </div>
      <div className="avLayout">
        <section className="card avStudio" aria-label="아바타 미리보기">
          <div className="avPortrait">
            <AvatarArt look={look} />
          </div>
          <div className="avFit">
            <div className="avName" aria-live="polite">
              <b>{outfits[look.outfit].name}</b>
              <small>
                {[
                  look.prop !== "none" || !theme ? props[look.prop].name : "",
                  theme?.name,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </div>
            <div className="avTools">
              <button
                className="soft"
                onClick={() => setDraft(null)}
                disabled={!dirty}
                title="저장한 모습으로 돌아가기"
              >
                <RotateCcw size={16} />
                원래대로
              </button>
              <button
                className="soft"
                onClick={randomize}
                disabled={busy || !canRoll}
                title={
                  canRoll
                    ? "무료와 보유 아이템만 사용"
                    : points(RANDOM_COST - available) + " 부족해요"
                }
              >
                <Dices size={17} />
                랜덤 {points(RANDOM_COST)}
              </button>
            </div>
            <button
              aria-pressed={visible}
              className="avToggle"
              onClick={() => setDraft({ version, look, visible: !visible })}
            >
              프로필에 사용
              <i />
            </button>
          </div>
          <button
            className="btn avSave"
            disabled={busy || short || (!dirty && !!wallet.look)}
            onClick={confirm}
          >
            {short ? (
              points(cost - available) + " 부족해요"
            ) : cost ? (
              <>
                <ShoppingBag size={18} />
                구매하고 저장 · {points(cost)}
              </>
            ) : (
              <>
                <Check size={18} />
                아바타 저장
              </>
            )}
          </button>
        </section>
        <section className="card avShop" aria-label="아이템 선택">
          <div className="avTabs">
            {tabs.map(([label, Icon]) => (
              <button
                key={label}
                onClick={() => setTab(label)}
                aria-pressed={tab === label}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </div>
          {tab === "얼굴" ? (
            <Features look={look} choose={choose} />
          ) : (
            <>
              {(tab === "의상" || closet) && (
                <>
                  {closet && <h2>의상</h2>}
                  {grid("outfit")}
                </>
              )}
              {(tab === "소품" || closet) && (
                <>
                  {closet && <h2>소품</h2>}
                  {grid("prop")}
                </>
              )}
              {(tab === "배경" || closet) && (
                <>
                  {closet && <h2>배경</h2>}
                  <Features look={look} choose={choose} backgroundOnly />
                  <h2>풍경</h2>
                  {grid("background")}
                </>
              )}
              {closet && <Features look={look} choose={choose} closet />}
            </>
          )}
        </section>
      </div>
    </>
  );
}
