const paths = {
  contracts: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8m-8 4h5',
  deposited: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  released: 'M4 16v4h16v-4M12 15V3m-4 4 4-4 4 4',
  refunded: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3',
  locked: 'M7 10V7a5 5 0 1 1 10 0v3M5 10h14v11H5Zm7 4v3',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 7v5h-5M4 17v-5h5m-4.2-3a8 8 0 0 1 13.3-3L20 9M4 15l1.9 3a8 8 0 0 0 13.3-3',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
}

export default function DashboardIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  )
}
