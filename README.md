# the tree
the tree 엔진용 [monaco editor 플러그인](https://github.com/wjdgustn/thetree-monaco) 기반 the seed의 신버전 에디터 디자인을 모방한 에디터

## 설치 가이드
1. the tree Frontend 디렉토리에 plugins/editor 폴더를 생성합니다.
1. 생성된 폴더에 git clone 명령어를 통해 플러그인을 다운로드합니다.
   ```shell
   git clone https://github.com/wjdgustn/thetree-monaco
   ```
1. npm i 명령어를 통해 라이브러리를 다운로드합니다.
   ```shell
    npm i
   ```
1. 스킨을 빌드하면 monaco editor가 포함됩니다.

## 비고
분할 보기는 기본적으로 활성화되어 있습니다. 비활성화하려면 프런트엔드 `.env.production.local`에 아래 설정을 추가하고 다시 빌드하면 됩니다.
```env
VITE_MONACO_SPLIT_PREVIEW=false
```
