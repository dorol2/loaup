import type { ReactNode } from 'react';
import { Section } from './fields';

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
);

export function Notes() {
  return (
    <Section tint title="계산 기준">
      <div className="note prose">
        <p>
          <b>항목마다 확실한 정도가 다릅니다.</b> 마력 주입은 공개 확률로 계산합니다. 재련 비용은{' '}
          <Out href="https://loaup.com/refine-efficiency">로아업</Out>의 단계별 평균 비용에서 1회 재료를 역산했고, 성공률과 장인의 기운(실패마다 성공률 ÷ 2.15)도 같은 방식으로 계산합니다. 선택 재료(불씨, 바늘)는 시도마다 넣을 때와 안 넣을 때의 평균 비용을 비교해 싼 쪽을 고릅니다. 파편과 실링은 넣지 않았습니다.
        </p>
        <p>
          재련의 전투력 증가는 방어구가 단계당 0.157~0.23%(로아업 0→1단계, <Out href="https://lopec.kr">로펙</Out> 19→25단계 사이를 이은 값), 무기·완갑이 0.5%(0→1단계 값을 모든 단계에 적용)입니다.
          보석은 10→11레벨 0.57%, 11→12레벨 0.37%가 로펙 2부 값이고, 9→10레벨까지의 0.53%는 추정입니다. 캐릭터 하나에서 확인한 값이라 직업과 스킬에 따라 다를 수 있습니다.
          각인(단계당 0.64%)과 스킬 위력(표기 수치의 1.21배)은{' '}
          <Out href="https://github.com/Hyunul/loa-compare">로아 저울</Out>이 2부 표본으로 추정한 값입니다. 연마와 젬은 직접 넣어야 합니다. 추천 탭의 실제 전투력으로 맞추기를 쓰면 이 추정치를 내 캐릭터에 맞출 수 있습니다.
        </p>
        <p>
          확률과 위상 경험치는 <Out href="https://m-lostark.game.onstove.com/Probability/%EB%A7%88%EB%A0%A5%20%EC%A3%BC%EC%9E%85">공식 확률 공개</Out>를 따릅니다.
          옵션 수치, 위상 배율(단계당 +15%), 1회 비용은 <Out href="https://arca.live/b/lostark/193242351">유저 가이드</Out> 값이라 장신구 일부는 게임 표시와 다를 수 있습니다.
        </p>
        <p>
          전투력 증가 점수는 추정 증가율에 지금 전투력을 곱한 근사치이며, 게임에 표시되는 변화와 다를 수 있습니다. 스킬 위력·피해 1%는 위 환산값을 곱하고, 기본 공격력은 내 수치 대비 비율, 힘·민첩·지능은 주스탯
          대비 비율의 절반으로 봅니다. 최대 마나와 방어력은 0으로 칩니다.
        </p>
        <p>슬롯 순위는 주입 한 번에 기대되는 옵션 개선과 위상 상승을 더해 비용으로 나눈 값입니다. 더 좋은 결과가 나올 때만 저장한다고 가정합니다.</p>
        <p>스마일게이트와 관계없는 팬 제작 도구입니다. 직업 문양은 로스트아크 공식 홈페이지의 그림이며 권리는 스마일게이트에 있습니다.</p>
      </div>
    </Section>
  );
}
