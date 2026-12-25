"use client";
import { tx } from "@/lib/i18n";
import { TopNav } from "@/components/TopNav";
import { DemoOffice } from "@/components/landing/DemoOffice";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";

/** 공개 서버(AUTH_MODE=accounts)와 체험판의 첫 화면 */
export function Landing() {
  return (
    <>
      <TopNav />
      <main className="wrap">
        <section className="hero">
          <div>
            <span className="eyebrow">{tx("오픈소스 · 비영리 · 무료")}</span>
            <h1><span className="keep">{tx("팀장 한 명에게 말하면")}</span><br /><mark className="keep">{tx("AI 팀이 일해요")}</mark></h1>
            <p>{tx("팀장이 개발·마케팅·디자인 팀원에게 일을 나눠 맡기고, 검수 팀원이 확인한 뒤 보고해요. 대표님은 대화하고 결재만 하면 돼요.")}</p>
            <div className="row">
              <a className="btn yellow big" href="/signup">{tx("무료로 시작하기")}</a>
              <a className="btn ghost big" href="/login">{tx("로그인")}</a>
            </div>
            <p className="muted" style={{ fontSize: 14, marginTop: 14 }}>{tx("무료 AI 키(Gemini · Groq · OpenRouter)로 돌아가요. 우리도, 여러분도 돈을 내지 않아요.")}</p>
          </div>
          <div className="hero-scene"><DemoOffice /></div>
        </section>

        <section className="how">
          <div className="how-chat" aria-label={tx("대화 예시")}>
            <div className="bub me"><span>{tx("경쟁사 조사하고 홍보 문구 써줘")}</span></div>
            <div className="bub them"><span className="bface"><Avatar n={5} /></span><span>{tx("네! 서치가 경쟁사 3곳을 조사하고, 그 결과로 카피가 홍보 문구를 쓸게요. 모아가 확인한 뒤 알려 드릴게요.")}</span></div>
            <div className="tcard" style={{ marginLeft: 38 }}>
              <div className="tchead"><Icon name="board" size={16} /><b>{tx("홍보 준비")}</b><span className="spacer" /><span className="muted">{tx("1/2 단계")}</span></div>
              <div className="progress thin"><i style={{ width: "50%" }} /></div>
              <div className="tstep"><span className="tsface"><Avatar n={0} /></span><div className="tsbody"><b>{tx("경쟁사 3곳 조사")}</b><span className="muted">{tx("1단계 · 서치 (리서치) → 모아 검수")}</span><span><span className="pill ok">{tx("완료")}</span></span></div></div>
              <div className="tstep"><span className="tsface"><Avatar n={6} /><i className="pulse" /></span><div className="tsbody"><b>{tx("홍보 문구 3개")}</b><span className="muted">{tx("2단계 · 카피 (마케팅)")}</span><span><span className="pill acc">{tx("작업 중")}</span></span></div></div>
            </div>
          </div>
          <div className="how-org">
            <h2>{tx("대표 → 팀장 → 팀원")}</h2>
            <p className="muted">{tx("대표님은 팀장하고만 이야기해요. 팀장은 일을 1~3단계로 나눠 알맞은 팀원에게 맡기고, 앞 단계 결과물을 다음 팀원에게 넘겨요.")}</p>
            <div className="orgmini">
              <span className="om boss"><Icon name="user" size={16} />{tx("대표 (나)")}</span><span className="omline" />
              <span className="om lead"><span className="omf"><Avatar n={5} /></span>{tx("하나 팀장")}</span><span className="omline" />
              <span className="om team">
                {[["서치", "리서치", 0], ["코다", "개발", 2], ["픽셀", "디자인", 4], ["카피", "마케팅", 6], ["모아", "검수", 7]].map(([n, f, a]) => (
                  <span key={n as string} className="omp"><span className="omf"><Avatar n={a as number} /></span><small>{tx(f as string)}</small></span>
                ))}
              </span>
            </div>
          </div>
        </section>

        <section className="steps4">
          <div><span className="n">1</span><b>{tx("가입하기")}</b><span className="muted">{tx("이름, 이메일, 비밀번호만 있으면 돼요.")}</span></div>
          <div><span className="n">2</span><b>{tx("AI 연결하기")}</b><span className="muted">{tx("안내를 따라 무료 키를 받아 붙여 넣어요. 3분이면 끝나요.")}</span></div>
          <div><span className="n">3</span><b>{tx("팀 꾸리기")}</b><span className="muted">{tx("하고 싶은 일을 고르면 팀장 1명과 분야별 팀원을 추천해요.")}</span></div>
          <div><span className="n">4</span><b>{tx("팀장과 대화하기")}</b><span className="muted">{tx("채팅이나 전화로 말하면 팀장이 팀원에게 일을 나눠요.")}</span></div>
        </section>

        <section style={{ display: "grid", gap: 14, margin: "8px 0 40px" }}>
          <h2 style={{ fontSize: 28 }}>{tx("안심하고 맡기는 규칙")}</h2>
          <div className="plans">
            <div className="card feat"><span className="fic"><Icon name="users" /></span><b>{tx("만든 사람 ≠ 확인한 사람")}</b>{tx("결과물은 꼭 다른 팀원이 검수해요.")}</div>
            <div className="card feat"><span className="fic"><Icon name="clock" /></span><b>{tx("인사팀이 비용을 지켜요")}</b>{tx("일이 없는 팀원은 자동으로 퇴근하고, 하루 사용량이 넘치면 멈춰요.")}</div>
            <div className="card feat"><span className="fic"><Icon name="stamp" /></span><b>{tx("되돌릴 수 없는 일은 결재")}</b>{tx("배포·결제·외부 메일·내보내기는 대표님이 승인해야 진행돼요.")}</div>
            <div className="card feat"><span className="fic"><Icon name="bolt" /></span><b>{tx("일에 맞는 AI")}</b>{tx("쉬운 일은 가벼운 모델, 어려운 일은 똑똑한 모델이 맡아요.")}</div>
          </div>
        </section>
      </main>
      <footer className="sitefoot">
        <span>{tx("오케스트라 · 오픈소스 비영리 프로젝트")}</span>
        <span className="muted">{tx("내 AI 키는 암호화해서 보관하고, 화면에는 끝 4자리만 보여요.")}</span>
      </footer>
    </>
  );
}
